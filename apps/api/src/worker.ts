import {
  catalogIndexHandlers,
  createChannelRegistry,
  createDeliverWebhook,
  createNotifyHandlers,
  createReturnRefundHandler,
  defineHandlers,
  getSettingsVersion,
  type JobHandlers,
  loadChannels,
  runMaintenanceOnce,
  runOutboxOnce,
} from "@openmers/core"
import { createApp } from "./app"
import { createCommerceConfig } from "./commerce/config"
import { notifyDeliveryOptionsFromEnv } from "./features/notify/email"
import {
  type CloudflareEnv,
  type CloudflarePlatform,
  createCloudflarePlatform,
} from "./platform/cloudflare"
import { createEdgeCache, type EdgeCacheStorage } from "./platform/cloudflare/edgeCache"
import { r2Storage } from "./platform/cloudflare/r2"
import { createDohResolver } from "./worker/doh"
import { r2S3Credentials, readWorkerEnv, type WorkerConfig, WorkerConfigError } from "./worker/env"

/**
 * Cloudflare Workers entry point (`01-platform-arayuzu` §11): the same `createApp` as the Node
 * server, built per request over D1/R2/KV/Queues. `fetch` serves HTTP, `queue` nudges the outbox
 * consumer and `scheduled` runs one outbox tick plus one maintenance tick.
 *
 * Webhook delivery needs the SSRF guard's DNS check, and Workers exposes no DNS lookup API, so
 * `webhook` jobs resolve through DNS over HTTPS (`./worker/doh`) before delivery. Workers' own
 * `fetch` cannot reach private ranges, but the guard still checks every resolved address before
 * sending. Known residual risk (roadmap 64.1): the resolved address is not pinned for the
 * subsequent fetch, leaving a DNS rebinding window.
 */

export const BOOKMARK_HEADER = "x-d1-bookmark"
export const BOOKMARK_COOKIE = "om_bm"

/** Worker `env` is the binding set plus plain vars and secrets; only strings are configuration. */
export type WorkerEnv = CloudflareEnv & Record<string, unknown>

export type ScheduledController = { scheduledTime: number; cron?: string }
export type QueueBatch = { messages: readonly unknown[]; queue?: string }

/** The fetch handler's third argument; only `waitUntil` is used here. */
export type RequestContext = { waitUntil(promise: Promise<unknown>): void }

/** The Workers global Cache API shape this entry point reads (`caches.default`). */
type CachesLike = { default?: EdgeCacheStorage }

/** Built per invocation: the Worker `env` is request-scoped and so is the e-mail configuration. */
function jobHandlers(config: WorkerConfig): JobHandlers {
  return defineHandlers({
    ...catalogIndexHandlers,
    // No provider when OPENMERS_EMAIL_API_KEY and OPENMERS_EMAIL_FROM are unset: rows are skipped.
    ...createNotifyHandlers(notifyDeliveryOptionsFromEnv(config)),
    "return.refund_requested": createReturnRefundHandler(
      async ({ platform, now }) => (await createCommerceConfig({ platform }).get(now)).payments,
    ),
    // No `allowPrivate` on the Worker: the delivery guard always checks resolved addresses.
    webhook: createDeliverWebhook({ resolve: createDohResolver() }),
  })
}

function isConfigError(error: unknown): error is WorkerConfigError {
  return error instanceof WorkerConfigError
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function configErrorResponse(error: WorkerConfigError): Response {
  // Names only (missing binding/variable); no values, no stack.
  return Response.json({ error: "CONFIGURATION", message: error.message }, { status: 500 })
}

/**
 * Builds the request-scoped platform. A missing/invalid binding becomes a configuration error so the
 * fetch path can answer with a clear 500 JSON instead of an opaque runtime crash.
 */
function platformFor(
  env: WorkerEnv,
  config: WorkerConfig,
  bookmark?: string,
  edge?: EdgeCacheStorage,
): CloudflarePlatform {
  try {
    return createCloudflarePlatform(env, {
      bookmark,
      edge,
      kek: config.OPENMERS_KEK,
      storage: env.MEDIA
        ? r2Storage(env.MEDIA, {
            publicBaseUrl: config.OPENMERS_MEDIA_URL,
            s3: r2S3Credentials(config),
          })
        : undefined,
    })
  } catch (error) {
    throw new WorkerConfigError(errorMessage(error))
  }
}

function readBookmark(request: Request): string | undefined {
  const header = request.headers.get(BOOKMARK_HEADER)
  if (header) return header
  const cookies = request.headers.get("cookie")
  if (!cookies) return undefined
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=")
    if (name !== BOOKMARK_COOKIE) continue
    try {
      return decodeURIComponent(rest.join("="))
    } catch {
      return undefined
    }
  }
  return undefined
}

function bookmarkCookie(bookmark: string, request: Request): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : ""
  return `${BOOKMARK_COOKIE}=${encodeURIComponent(bookmark)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=300${secure}`
}

/** Hands the read-session bookmark to the next request as both a header and a cookie. */
function withBookmark(
  response: Response,
  bookmark: string | undefined,
  request: Request,
): Response {
  if (!bookmark) return response
  const headers = new Headers(response.headers)
  headers.set(BOOKMARK_HEADER, bookmark)
  headers.append("set-cookie", bookmarkCookie(bookmark, request))
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

async function handleRequest(
  request: Request,
  env: WorkerEnv,
  ctx?: RequestContext,
): Promise<Response> {
  try {
    const config = readWorkerEnv(env)
    // The same handle serves the HTTP cache and URL-shaped purge tags; absent outside Workers.
    const cache = (globalThis as unknown as { caches?: CachesLike }).caches?.default
    const platform = platformFor(env, config, readBookmark(request), cache)
    const app = createApp({
      platform,
      // Request-scoped: a module-level snapshot would go stale and be shared across isolates.
      channels: createChannelRegistry({
        load: () => loadChannels(platform),
        // shortcut: the channel table version is the global settings version for now (item 14).
        version: () => getSettingsVersion(platform.db),
        checkEveryMs: 30_000,
      }),
      authSecret: config.OPENMERS_AUTH_SECRET,
      publicUrl: config.OPENMERS_PUBLIC_URL,
      edge: cache
        ? {
            cache: createEdgeCache(cache),
            // Without a context (Node tests) the store still runs, just not under `waitUntil`.
            waitUntil: (promise) => (ctx ? ctx.waitUntil(promise) : void promise),
          }
        : undefined,
    })
    const response = await app.fetch(request)
    return withBookmark(response, platform.collectBookmark(), request)
  } catch (error) {
    if (isConfigError(error)) return configErrorResponse(error)
    console.error("worker fetch failed", error)
    return Response.json({ error: "INTERNAL" }, { status: 500 })
  }
}

async function tick(kind: "scheduled" | "queue", env: WorkerEnv, now: number): Promise<void> {
  try {
    const config = readWorkerEnv(env)
    const platform = platformFor(env, config)
    const counters = await runOutboxOnce(platform, jobHandlers(config), { now, limit: 20 })
    if (kind === "queue") return
    const commerce = createCommerceConfig({ platform, publicUrl: config.OPENMERS_PUBLIC_URL })
    await runMaintenanceOnce(platform, { now, payments: (await commerce.get(now)).payments })
    console.log("scheduled tick", counters)
  } catch (error) {
    // The outbox row stays pending and the cron sweep retries; a poison message must not loop.
    console.error(`${kind} tick failed`, error)
  }
}

export default {
  fetch: handleRequest,
  async scheduled(controller: ScheduledController, env: WorkerEnv): Promise<void> {
    await tick("scheduled", env, controller.scheduledTime || Date.now())
  },
  async queue(_batch: QueueBatch, env: WorkerEnv): Promise<void> {
    await tick("queue", env, Date.now())
  },
}

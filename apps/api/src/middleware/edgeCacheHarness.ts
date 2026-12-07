import { type Channel, type ChannelSnapshot, indexDomains } from "@openmers/core"
import { Hono } from "hono"
import type { AppEnv } from "../http/env"
import type { ApiInitialContext } from "../orpc/base"
import { createEdgeCache, type EdgeCacheStorage } from "../platform/cloudflare/edgeCache"
import { cacheHeaders } from "./cacheHeaders"
import { edgeCache } from "./edgeCache"

export const HOST = "shop.test"

export function channel(over: {
  publicId: string
  code: string
  domain?: string
  defaultLang?: string
  langs?: string[]
}): Channel {
  return {
    publicId: over.publicId,
    code: over.code,
    defaultLang: over.defaultLang ?? "en",
    defaultCurrency: "USD",
    langs: over.langs ?? ["en"],
    currencies: ["USD"],
    domains: [
      {
        domain: over.domain ?? HOST,
        isPrimary: true,
        secondaryMode: "serve",
        defaultLang: null,
      },
    ],
  } as unknown as Channel
}

export function snapshot(channels: readonly Channel[]): ChannelSnapshot {
  return { channels: [...channels], byDomain: indexDomains(channels), version: 1 }
}

/** Stands in for the zone purge API: drops entries whose `Cache-Tag` carries a purged tag. */
export function tagPurgeFetch(entries: Map<string, Response>) {
  const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { tags = [] } = JSON.parse(String(init?.body)) as { tags?: string[] }
    for (const [key, response] of entries) {
      const stored = new Set((response.headers.get("cache-tag") ?? "").split(","))
      if (tags.some((tag) => stored.has(tag))) entries.delete(key)
    }
    return new Response(null, { status: 204 })
  }
  return { fetch: fetchImpl }
}

/** In-memory stand-in for `caches.default`; no Workers runtime involved. */
export function fakeCache() {
  const entries = new Map<string, Response>()
  const storage: EdgeCacheStorage = {
    async match(request) {
      return entries.get(request.url)?.clone()
    },
    async put(request, response) {
      entries.set(request.url, response.clone())
    },
    async delete(request) {
      return entries.delete(request.url)
    },
  }
  return { entries, storage }
}

export function harness(channels: readonly Channel[]) {
  const fake = fakeCache()
  const cache = createEdgeCache(fake.storage)
  const pending: Promise<unknown>[] = []
  const table = snapshot(channels)
  const app = new Hono<AppEnv>()

  app.use("*", async (c, next) => {
    c.set("apiContext", {
      snapshot: table,
      host: new URL(c.req.url).host,
      channelHeader: c.req.header("x-openmers-channel") ?? null,
      lang: c.req.header("x-openmers-lang") ?? null,
      cacheParams: { products: [] },
    } as unknown as ApiInitialContext)
    c.set("requestId", "req_test")
    c.set("channel", "main")
    await next()
  })
  app.use("*", edgeCache({ cache, waitUntil: (p) => pending.push(p) }))
  app.use("*", cacheHeaders())

  app.get("/api/health", (c) => c.text(c.req.header("x-test-body") ?? "ok"))
  app.get("/api/catalog/product", (c) => c.json({ lang: c.req.header("x-openmers-lang") ?? "en" }))
  app.get("/api/catalog/list", (c) => {
    c.get("apiContext").cacheParams.products.push("prd_test")
    return c.json({ items: [{ product: "prd_test" }], nextCursor: null })
  })
  app.get("/api/cookie", (c) => {
    c.header("Set-Cookie", "om_s=abc; HttpOnly")
    c.header("Cache-Control", "public, max-age=60, s-maxage=120")
    c.header("Cache-Tag", "shell")
    return c.text("cookie")
  })

  return {
    app,
    entries: fake.entries,
    storage: fake.storage,
    flush: () => Promise.all(pending.splice(0)),
  }
}

import { lookup } from "node:dns/promises"
import { createServer } from "node:http"
import { getRequestListener } from "@hono/node-server"
import {
  catalogIndexHandlers,
  composeJobHandlers,
  createChannelRegistry,
  createDeliverWebhook,
  createNotifyHandlers,
  createReportHandlers,
  createReturnRefundHandler,
  createUnsubscribeSigner,
  defineHandlers,
  getSettingsVersion,
  loadChannels,
  logError,
  unconsumedEventHandlers,
} from "@openmers/core"
import { createApp } from "./app"
import { runBootCompatibilityCheck } from "./boot/compat"
import { createCommerceConfig } from "./commerce/config"
import { fakeExternalTaxPort } from "./commerce/fakeExternalTax"
import { httpExternalTaxPort } from "./commerce/httpExternalTax"
import { agentRuntimeFromEnv } from "./features/agent/runtime"
import { emailConfigFromEnv } from "./platform/email"
import { readEnv } from "./platform/env"
import { createNodePlatform } from "./platform/node"
import { applyPendingMigrations, listMigrationFiles } from "./platform/node/migrate"
import { createPinnedWebhookFetch } from "./platform/node/pinnedFetch"
import { openNodeSqlite } from "./platform/node/sqlite"
import { createStaticSites } from "./platform/node/staticSites"
import { storageFromEnv } from "./platform/node/storage"
import { trustedProxies } from "./platform/node/trustedProxies"
import { createPoller } from "./worker/poller"

// Node entry point (`01-platform-arayuzu` §11): env → Platform → app.
// Modes (same document): `--worker` is only the job consumer; without flags, API + an in-process consumer.
// When OPENMERS_MIGRATIONS_DIR is set, pending migrations are applied before the platform is created
// (§6.10); the Docker image runs `node dist/server.js` directly, without a separate migration step.
const env = readEnv()
const notifyEmail = emailConfigFromEnv(env)
if (notifyEmail && !env.OPENMERS_PUBLIC_URL) {
  console.warn("OPENMERS_PUBLIC_URL is unset: invite and password e-mails will carry no link")
}
const workerOnly = process.argv.includes("--worker")
// Advisory pre-flight: log every incompatibility but never stop startup (SIRA 229).
runBootCompatibilityCheck()
const sqlite = openNodeSqlite(env.OPENMERS_DB)
// `undefined` means this runtime cannot list migrations (unknown readiness, never "not ready").
const migrationFiles = env.OPENMERS_MIGRATIONS_DIR
  ? listMigrationFiles(env.OPENMERS_MIGRATIONS_DIR)
  : undefined
if (env.OPENMERS_MIGRATIONS_DIR) {
  const applied = applyPendingMigrations(sqlite, env.OPENMERS_MIGRATIONS_DIR)
  console.log(
    applied.length > 0 ? `applied migrations: ${applied.join(", ")}` : "no pending migrations",
  )
}
const { storage, local } = storageFromEnv(env)
const platform = createNodePlatform({ sqlite, kek: env.OPENMERS_KEK, storage })

// One commerce configuration for API and worker (payment registry for sweep and reconcile).
const commerce = createCommerceConfig({
  platform,
  publicUrl: env.OPENMERS_PUBLIC_URL,
  externalTax: httpExternalTaxPort() ?? fakeExternalTaxPort(),
})

// Handlers arrive with their own features; unregistered topics become `failed`.
const poller = createPoller({
  platform,
  payments: async (now) => (await commerce.get(now)).payments,
  handlers: composeJobHandlers(
    catalogIndexHandlers,
    createNotifyHandlers({
      email: notifyEmail?.email,
      from: notifyEmail?.from,
      unsubscribe: createUnsubscribeSigner(env.OPENMERS_AUTH_SECRET),
    }),
    createReportHandlers(),
    unconsumedEventHandlers,
    defineHandlers({
      "return.refund_requested": createReturnRefundHandler(
        async ({ now }) => (await commerce.get(now)).payments,
      ),
      webhook: createDeliverWebhook({
        allowPrivate: env.OPENMERS_WEBHOOK_ALLOW_PRIVATE,
        resolve: async (hostname) =>
          (await lookup(hostname, { all: true })).map((entry) => entry.address),
        // Node can pin; the Worker runtime cannot, so only this path gets the pinned transport.
        fetch: createPinnedWebhookFetch(),
      }),
    }),
  ),
  onError: (error) => logError("iş turu hatası", error),
})
poller.start()

const channels = createChannelRegistry({
  load: () => loadChannels(platform),
  // shortcut: the channel table version is the global settings version for now; per-channel counter sum in item 14.
  version: () => getSettingsVersion(platform.db),
  checkEveryMs: 30_000,
})

// One process serves API + admin + storefront (self-host, roadmap 7 item 55). API prefixes stay
// with Hono; site paths are answered from the build directories, which the image sets. Without
// either directory the Node entry stays API-only (`--worker`, tests, or sites served elsewhere).
const app = createApp({
  platform,
  channels,
  commerce,
  authSecret: env.OPENMERS_AUTH_SECRET,
  publicUrl: env.OPENMERS_PUBLIC_URL,
  localStorage: local,
  agent: agentRuntimeFromEnv(env),
  notify: notifyEmail,
  webhookAllowPrivate: env.OPENMERS_WEBHOOK_ALLOW_PRIVATE,
  behindCloudflare: env.OPENMERS_BEHIND_CLOUDFLARE,
  isProxy: env.OPENMERS_TRUSTED_PROXIES ? trustedProxies(env.OPENMERS_TRUSTED_PROXIES) : undefined,
  migrationFiles,
})
const sites = createStaticSites({
  adminDir: env.OPENMERS_ADMIN_DIR,
  storefrontDir: env.OPENMERS_STOREFRONT_DIR,
})
const apiListener = getRequestListener(app.fetch)
const server = workerOnly
  ? undefined
  : createServer((incoming, outgoing) => {
      if (sites?.handles(incoming.url ?? "/")) {
        void sites.handle(incoming, outgoing).catch((error) => {
          logError("statik site hatası", error)
          if (!outgoing.headersSent) outgoing.writeHead(500)
          outgoing.end()
        })
        return
      }
      void apiListener(incoming, outgoing)
    }).listen(env.PORT, () => console.log(`openmers api http://localhost:${env.PORT}`))

if (workerOnly) console.log("openmers iş tüketicisi (--worker)")

// Graceful shutdown: the running batch finishes, then connections close.
let closing = false
async function shutdown(): Promise<void> {
  if (closing) return
  closing = true
  server?.close()
  await poller.stop()
  platform.close()
}

process.on("SIGTERM", () => void shutdown())
process.on("SIGINT", () => void shutdown())

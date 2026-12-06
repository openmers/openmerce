import { lookup } from "node:dns/promises"
import { serve } from "@hono/node-server"
import {
  catalogIndexHandlers,
  createChannelRegistry,
  createDeliverWebhook,
  defineHandlers,
  getSettingsVersion,
  loadChannels,
} from "@openmers/core"
import { createApp } from "./app"
import { createCommerceConfig } from "./commerce/config"
import { agentRuntimeFromEnv } from "./features/agent/runtime"
import { readEnv } from "./platform/env"
import { createNodePlatform } from "./platform/node"
import { applyPendingMigrations } from "./platform/node/migrate"
import { createPinnedWebhookFetch } from "./platform/node/pinnedFetch"
import { openNodeSqlite } from "./platform/node/sqlite"
import { storageFromEnv } from "./platform/node/storage"
import { createPoller } from "./worker/poller"

// Node entry point (`01-platform-arayuzu` §11): env → Platform → app.
// Modes (same document): `--worker` is only the job consumer; without flags, API + an in-process consumer.
// When OPENMERS_MIGRATIONS_DIR is set, pending migrations are applied before the platform is created
// (§6.10); the Docker image runs `node dist/server.js` directly, without a separate migration step.
const env = readEnv()
const workerOnly = process.argv.includes("--worker")
const sqlite = openNodeSqlite(env.OPENMERS_DB)
if (env.OPENMERS_MIGRATIONS_DIR) {
  const applied = applyPendingMigrations(sqlite, env.OPENMERS_MIGRATIONS_DIR)
  console.log(
    applied.length > 0 ? `applied migrations: ${applied.join(", ")}` : "no pending migrations",
  )
}
const { storage, local } = storageFromEnv(env)
const platform = createNodePlatform({ sqlite, kek: env.OPENMERS_KEK, storage })

// One commerce configuration for API and worker (payment registry for sweep and reconcile).
const commerce = createCommerceConfig({ platform })

// Handlers arrive with their own features; unregistered topics become `failed`.
const poller = createPoller({
  platform,
  payments: async (now) => (await commerce.get(now)).payments,
  handlers: defineHandlers({
    ...catalogIndexHandlers,
    webhook: createDeliverWebhook({
      allowPrivate: env.OPENMERS_WEBHOOK_ALLOW_PRIVATE,
      resolve: async (hostname) =>
        (await lookup(hostname, { all: true })).map((entry) => entry.address),
      // Node can pin; the Worker runtime cannot, so only this path gets the pinned transport.
      fetch: createPinnedWebhookFetch(),
    }),
  }),
  onError: (error) => console.error("iş turu hatası:", error),
})
poller.start()

const channels = createChannelRegistry({
  load: () => loadChannels(platform),
  // shortcut: the channel table version is the global settings version for now; per-channel counter sum in item 14.
  version: () => getSettingsVersion(platform.db),
  checkEveryMs: 30_000,
})

const server = workerOnly
  ? undefined
  : serve(
      {
        fetch: createApp({
          platform,
          channels,
          commerce,
          authSecret: env.OPENMERS_AUTH_SECRET,
          publicUrl: env.OPENMERS_PUBLIC_URL,
          localStorage: local,
          agent: agentRuntimeFromEnv(env),
          webhookAllowPrivate: env.OPENMERS_WEBHOOK_ALLOW_PRIVATE,
        }).fetch,
        port: env.PORT,
      },
      (info) => console.log(`openmers api http://localhost:${info.port}`),
    )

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

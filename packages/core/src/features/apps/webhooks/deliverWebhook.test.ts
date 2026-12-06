import { createAdminUser, openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Platform } from "../../../platform"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { installPrivateApp } from "../install/installPrivateApp"
import { createDeliverWebhook, type WebhookFetch } from "./deliverWebhook"

const NOW = 1_700_000_000_000
const ADMIN_ID = 1
const HOOK = "https://app.example/hooks"
const VALIDATED = ["93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"]

type Db = Database.Database

/** Test platform: real SQLite, in-memory ports, and an awake vault for the webhook secret. */
function platform(conn: Db): Platform {
  return { ...sqlitePlatform(conn), secrets: { kek: "test-kek" } }
}

async function installed(p: Platform, conn: Db) {
  await createAdminUser(conn, {
    id: ADMIN_ID,
    publicId: "adm_wh_unit01",
    name: "Admin",
    email: "admin@example.com",
    now: NOW,
  })
  const { app } = await installPrivateApp(
    p,
    {
      name: "Loyalty",
      permissions: [],
      installedByAdminId: ADMIN_ID,
      webhooks: [{ topic: "order.placed", url: HOOK }],
    },
    NOW,
  )
  return app
}

const job = (appInstallationId: number) => ({
  id: 1,
  publicId: "evt_test000001",
  kind: "webhook" as const,
  topic: "order.placed",
  payload: { order: "ord_test01" },
  appInstallationId,
  attempts: 0,
})

describe("webhook delivery", () => {
  let conn: Db
  beforeEach(() => {
    conn = openTestDb()
  })
  afterEach(() => {
    conn.close()
  })

  it("hands the validated addresses to the fetcher as the third argument", async () => {
    const p = platform(conn)
    const app = await installed(p, conn)
    const seen: { url: string; resolution?: { addresses: readonly string[] } }[] = []
    const fetchImpl: WebhookFetch = async (url, _init, resolution) => {
      seen.push({ url, resolution })
      return new Response(null, { status: 204 })
    }

    await createDeliverWebhook({
      fetch: fetchImpl,
      resolve: async () => VALIDATED,
      timeoutMs: 1_000,
    })(job(app.id), { platform: p, now: NOW })

    expect(seen).toHaveLength(1)
    expect(seen[0]?.url).toBe(HOOK)
    expect(seen[0]?.resolution).toEqual({ addresses: VALIDATED })
  })

  it("sends an empty address list when no resolver ran", async () => {
    const p = platform(conn)
    const app = await installed(p, conn)
    let resolution: { addresses: readonly string[] } | undefined
    const fetchImpl: WebhookFetch = async (_url, _init, extra) => {
      resolution = extra
      return new Response(null, { status: 204 })
    }

    await createDeliverWebhook({ fetch: fetchImpl })(job(app.id), { platform: p, now: NOW })

    expect(resolution).toEqual({ addresses: [] })
  })
})

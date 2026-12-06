import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createFakeD1, type FakeD1 } from "./platform/cloudflare/fakeD1"
import worker, { BOOKMARK_COOKIE, BOOKMARK_HEADER, type WorkerEnv } from "./worker"

const SECRET = "test-auth-secret-0123456789abcdef0123"
const NOW = 1_700_000_000_000
const HOST = "shop.test"

let fake: FakeD1 | undefined

afterEach(() => {
  fake?.close()
  fake = undefined
})

/** Real migrations plus one channel: health resolution needs the channel tables. */
function migratedD1(): FakeD1 {
  const database = openTestDb()
  database.exec(`
    INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs,
      created_at, updated_at)
    VALUES ('chn_0000000001', 'main', 'USD', '["USD"]', 'en', '["en"]', ${NOW}, ${NOW});
    INSERT INTO channel_domains (channel_id, domain, is_primary, created_at, updated_at)
    VALUES (1, '${HOST}', 1, ${NOW}, ${NOW});
  `)
  if (!fake) fake = createFakeD1({ database, withSession: true })
  return fake
}

function env(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    DB: migratedD1().binding,
    OPENMERS_AUTH_SECRET: SECRET,
    OPENMERS_PUBLIC_URL: `https://${HOST}`,
    ...overrides,
  }
}

function request(path = "/api/health", headers: Record<string, string> = {}): Request {
  return new Request(`https://${HOST}${path}`, { headers })
}

describe("worker entry point", () => {
  it("serves the health path through the app", async () => {
    const response = await worker.fetch(request(), env())
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, channel: "main" })
  })

  it("reads the bookmark from a header or cookie and writes the observed one back", async () => {
    const first = await worker.fetch(request("/api/health", { [BOOKMARK_HEADER]: "bm-in" }), env())
    expect(first.headers.get(BOOKMARK_HEADER)).toBe("bm-1")
    expect(first.headers.get("set-cookie")).toContain(`${BOOKMARK_COOKIE}=bm-1`)

    const second = await worker.fetch(
      request("/api/health", { cookie: `${BOOKMARK_COOKIE}=bm-1` }),
      env(),
    )
    expect(second.headers.get(BOOKMARK_HEADER)).toBe("bm-2")
    expect(second.headers.get("set-cookie")).toContain(`${BOOKMARK_COOKIE}=bm-2`)
  })

  it("answers a missing D1 binding with a clear 500 JSON instead of crashing", async () => {
    const response = await worker.fetch(request(), { OPENMERS_AUTH_SECRET: SECRET })
    expect(response.status).toBe(500)
    expect(response.headers.get("content-type")).toContain("application/json")
    const body = (await response.json()) as { error: string; message: string }
    expect(body.error).toBe("CONFIGURATION")
    expect(body.message).toMatch(/D1 binding/)
  })

  it("runs one outbox tick from the queue handler", async () => {
    const d1 = migratedD1()
    d1.sqlite
      .prepare(
        `INSERT INTO outbox (public_id, kind, event, payload, status, priority, next_attempt_at,
           created_at, updated_at) VALUES (?, 'reindex', 'product.changed', ?, 'pending', 0, 0, ?, ?)`,
      )
      .run("evt_0000000001", JSON.stringify({ product: "prod_missing" }), NOW, NOW)

    await worker.queue({ messages: [{}] }, env())

    const row = d1.sqlite
      .prepare("SELECT status FROM outbox WHERE public_id = ?")
      .get("evt_0000000001") as { status: string }
    expect(row.status).toBe("sent")
  })

  it("runs one maintenance tick from the scheduled handler", async () => {
    const d1 = migratedD1()
    await worker.scheduled({ scheduledTime: NOW, cron: "*/5 * * * *" }, env())
    const row = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM scheduled_runs").get() as { n: number }
    expect(row.n).toBeGreaterThan(0)
  })
})

import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import type { OutboxJob } from "../../../jobs/types"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { runReportExportCleanup } from "./cleanup"
import { REPORT_EXPORT_CLEANUP_EVENT, REPORT_EXPORT_EVENT } from "./events"
import { runReportExport } from "./runExport"

const NOW = Date.UTC(2026, 0, 1, 12)
const DAY = "2026-01-01"

function run(db: import("better-sqlite3").Database, text: string, ...args: unknown[]): number {
  return Number(db.prepare(text).run(...args).lastInsertRowid)
}

function channel(db: import("better-sqlite3").Database, publicId: string, code: string): number {
  return run(
    db,
    `INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs,
       timezone, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', 'UTC', ?, ?)`,
    publicId,
    code,
    NOW,
    NOW,
  )
}

function admin(db: import("better-sqlite3").Database, email: string, status = "active"): number {
  return run(
    db,
    `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
     VALUES (?, 'Owner', ?, ?, ?, ?)`,
    `adm_${email}`,
    email,
    status,
    NOW,
    NOW,
  )
}

function customer(
  db: import("better-sqlite3").Database,
  publicId: string,
  email: string,
  channelId: number,
  firstName = "Ada",
): number {
  const id = run(
    db,
    `INSERT INTO customers (public_id, email, email_normalized, first_name, source, created_at,
       updated_at) VALUES (?, ?, ?, ?, 'checkout', ?, ?)`,
    publicId,
    email,
    email,
    firstName,
    NOW,
    NOW,
  )
  run(
    db,
    "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
    id,
    channelId,
    NOW,
  )
  return id
}

function order(
  db: import("better-sqlite3").Database,
  number: string,
  channelId: number,
  customerId: number,
): void {
  const method = run(
    db,
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES (?, 'Fake', 0, 'fake', ?, ?)`,
    `fake_${number}`,
    NOW,
    NOW,
  )
  const reservation = run(
    db,
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
       payment_method_id, status, expires_at, created_at, updated_at)
     VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
    `rsv_${number}`,
    channelId,
    method,
    NOW,
    NOW,
    NOW,
  )
  run(
    db,
    `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
       subtotal_net, tax_total, total_gross, discount_total, shipping_total, state, payment_status,
       lang, placed_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'USD', 1000, 200, 1200, 0, 0, 'placed', 'paid', 'en', ?, ?)`,
    `ord_${number}`,
    number,
    channelId,
    customerId,
    reservation,
    NOW,
    NOW,
  )
}

function exportJob(publicId: string, payload: Record<string, unknown>): OutboxJob {
  return {
    id: 1,
    publicId,
    kind: "event",
    topic: REPORT_EXPORT_EVENT,
    payload,
    appInstallationId: null,
    attempts: 0,
  }
}

async function csvOf(platform: ReturnType<typeof sqlitePlatform>, key: string): Promise<string> {
  const object = await platform.storage.get(key)
  if (!object) throw new Error("missing object")
  return new Response(object.body).text()
}

describeOnTargets("report export", (getDb) => {
  it("exports only the request channel and e-mails only the requester, with no link in the payload", async () => {
    const db = getDb()
    const platform = sqlitePlatform(db)
    const alpha = channel(db, "chn_alpha", "alpha")
    const beta = channel(db, "chn_beta", "beta")
    const buyer = customer(db, "cus_a", "buyer-a@example.com", alpha)
    const other = customer(db, "cus_b", "buyer-b@example.com", beta)
    order(db, "A-1", alpha, buyer)
    order(db, "B-1", beta, other)
    const owner = admin(db, "owner@example.com")

    await runReportExport(
      exportJob("evt_export1", {
        kind: "orders",
        channelId: alpha,
        from: DAY,
        to: DAY,
        adminUserId: owner,
      }),
      { platform, now: NOW },
    )

    const [key] = platform.storage.keys()
    if (!key) throw new Error("no export written")
    const csv = await csvOf(platform, key)
    expect(csv).toContain("A-1")
    expect(csv).not.toContain("B-1")

    const notify = db.prepare("SELECT payload FROM outbox WHERE kind = 'notify'").all() as {
      payload: string
    }[]
    expect(notify).toHaveLength(1)
    const payload = JSON.parse(notify[0]?.payload ?? "{}") as Record<string, unknown>
    expect(payload.recipient).toBe("owner@example.com")
    expect(JSON.stringify(payload)).not.toContain("http")
    expect(JSON.stringify(payload)).not.toContain("expires=")
    expect(payload.data).toMatchObject({ objectKey: key, truncated: false })
  })

  it("guards CSV cells against spreadsheet formulas", async () => {
    const db = getDb()
    const platform = sqlitePlatform(db)
    const chn = channel(db, "chn_main", "main")
    customer(db, "cus_x", "x@example.com", chn, "=1+1")
    const owner = admin(db, "owner@example.com")

    await runReportExport(
      exportJob("evt_export2", { kind: "customers", channelId: chn, adminUserId: owner }),
      { platform, now: NOW },
    )
    const [key] = platform.storage.keys()
    if (!key) throw new Error("no export written")
    expect(await csvOf(platform, key)).toContain("'=1+1")
  })

  it("sends nothing when the requester is no longer active", async () => {
    const db = getDb()
    const platform = sqlitePlatform(db)
    const chn = channel(db, "chn_main", "main")
    const owner = admin(db, "off@example.com", "suspended")

    await runReportExport(
      exportJob("evt_export3", { kind: "customers", channelId: chn, adminUserId: owner }),
      { platform, now: NOW },
    )
    expect(platform.storage.keys()).toHaveLength(0)
    expect(db.prepare("SELECT count(*) AS n FROM outbox WHERE kind = 'notify'").get()).toEqual({
      n: 0,
    })
  })

  it("deletes the object on the delayed cleanup job", async () => {
    const db = getDb()
    const platform = sqlitePlatform(db)
    await platform.storage.put("private/exports/x.csv", "data")
    await runReportExportCleanup(
      {
        id: 2,
        publicId: "evt_clean",
        kind: "event",
        topic: REPORT_EXPORT_CLEANUP_EVENT,
        payload: { objectKey: "private/exports/x.csv" },
        appInstallationId: null,
        attempts: 0,
      },
      { platform, now: NOW + 86_400_000 },
    )
    expect(platform.storage.keys()).toHaveLength(0)
  })
})

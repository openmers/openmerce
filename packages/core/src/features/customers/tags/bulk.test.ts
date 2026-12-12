import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../../channels"
import { bulkTagCustomers } from "./bulk"
import { CUSTOMER_TAG_LIMIT } from "./normalize"

const NOW = 1_700_000_000_000

async function setup() {
  const conn = openTestDb()
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  const channelId = conn
    .prepare("SELECT id FROM channels WHERE code = 'main'")
    .pluck()
    .get() as number
  const adminId = Number(
    conn
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_bulk', 'Ada', 'ada-bulk@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  const ctx = {
    platform: p,
    now: NOW,
    actor: { type: "admin" as const, id: adminId, permissions: new Set<string>() },
    requestId: "req_bulk",
    channelId,
  }
  return { conn, ctx, channelId }
}

/** `channelId` null leaves the customer outside every channel the admin can see. */
function insertCustomer(
  conn: Database.Database,
  channelId: number | null,
  publicId: string,
  state = "active",
) {
  const id = Number(
    conn
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
         VALUES (?, ?, ?, 'checkout', ?, ?, ?)`,
      )
      .run(publicId, `${publicId}@example.com`, `${publicId}@example.com`, state, NOW, NOW)
      .lastInsertRowid,
  )
  if (channelId !== null) {
    conn
      .prepare(
        "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(id, channelId, NOW)
  }
  return id
}

const tagsOf = (conn: Database.Database, id: number) =>
  conn.prepare("SELECT tag FROM customer_tags WHERE customer_id = ?").pluck().all(id)
const auditRows = (conn: Database.Database) =>
  conn.prepare("SELECT action, after FROM audit_log WHERE entity_type = 'customer_tag'").all() as {
    action: string
    after: string
  }[]

describe("bulkTagCustomers", () => {
  it("adds and removes idempotently with one audit row per changing call", async () => {
    const { conn, ctx, channelId } = await setup()
    const a = insertCustomer(conn, channelId, "cus_a")
    const b = insertCustomer(conn, channelId, "cus_b")
    const customerIds = ["cus_a", "cus_b", "cus_a"]

    expect(await bulkTagCustomers(ctx, { tag: " VIP ", action: "add", customerIds })).toEqual({
      changed: 2,
      unchanged: 0,
      missing: 0,
      skipped: 0,
    })
    expect(tagsOf(conn, a)).toEqual(["vip"])
    expect(await bulkTagCustomers(ctx, { tag: "vip", action: "add", customerIds })).toMatchObject({
      changed: 0,
      unchanged: 2,
    })
    expect(
      await bulkTagCustomers(ctx, { tag: "vip", action: "remove", customerIds: ["cus_b"] }),
    ).toMatchObject({ changed: 1, unchanged: 0 })
    expect(tagsOf(conn, b)).toEqual([])
    expect(
      await bulkTagCustomers(ctx, { tag: "vip", action: "remove", customerIds: ["cus_b"] }),
    ).toMatchObject({ changed: 0, unchanged: 1 })

    const audits = auditRows(conn)
    expect(audits.map((row) => row.action)).toEqual([
      "customers:tag.bulk_add",
      "customers:tag.bulk_remove",
    ])
    expect(JSON.parse(audits[0]?.after ?? "{}")).toMatchObject({ tag: "vip", changed: 2 })
  })

  it("counts out-of-channel and unknown customers as missing, anonymized and full as skipped", async () => {
    const { conn, ctx, channelId } = await setup()
    const outside = insertCustomer(conn, null, "cus_outside")
    insertCustomer(conn, channelId, "cus_anon", "anonymized")
    const full = insertCustomer(conn, channelId, "cus_full")
    for (let i = 0; i < CUSTOMER_TAG_LIMIT; i += 1) {
      conn.prepare("INSERT INTO customer_tags (customer_id, tag) VALUES (?, ?)").run(full, `t${i}`)
    }

    const result = await bulkTagCustomers(ctx, {
      tag: "vip",
      action: "add",
      customerIds: ["cus_outside", "cus_unknown", "cus_anon", "cus_full"],
    })
    expect(result).toEqual({ changed: 0, unchanged: 0, missing: 2, skipped: 2 })
    expect(tagsOf(conn, outside)).toEqual([])
    expect(auditRows(conn)).toEqual([])
  })

  it("rejects an invalid tag, an empty list and more than 500 customers", async () => {
    const { ctx } = await setup()
    const many = Array.from({ length: 501 }, (_, i) => `cus_${i}`)
    for (const input of [
      { tag: "bad tag", customerIds: ["cus_a"] },
      { tag: "vip", customerIds: [] },
      { tag: "vip", customerIds: many },
    ]) {
      await expect(bulkTagCustomers(ctx, { ...input, action: "add" })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      })
    }
  })

  it("handles 500 customers across bound-parameter chunks", async () => {
    const { conn, ctx, channelId } = await setup()
    const customerIds = Array.from({ length: 500 }, (_, i) => {
      insertCustomer(conn, channelId, `cus_${i}`)
      return `cus_${i}`
    })
    expect(await bulkTagCustomers(ctx, { tag: "vip", action: "add", customerIds })).toMatchObject({
      changed: 500,
      missing: 0,
    })
    expect(conn.prepare("SELECT count(*) FROM customer_tags").pluck().get()).toBe(500)
  })
})

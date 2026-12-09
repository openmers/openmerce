import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../../channels"
import { renameCustomerTag } from "./mutations"
import { CUSTOMER_TAG_LIMIT } from "./normalize"
import { listAdminCustomerTags } from "./read"

const NOW = 1_700_000_000_000
type Platform = ReturnType<typeof sqlitePlatform>

async function setup() {
  const conn = openTestDb()
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  conn
    .prepare(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, is_default, created_at, updated_at)
       VALUES ('chn_two', 'two', 'USD', '["USD"]', '["en"]', 0, ?, ?)`,
    )
    .run(NOW, NOW)
  const channels = conn.prepare("SELECT code, id FROM channels").all() as {
    code: string
    id: number
  }[]
  const main = channels.find((c) => c.code === "main")?.id as number
  const two = channels.find((c) => c.code === "two")?.id as number
  const adminId = Number(
    conn
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_tag2', 'Ada', 'ada-rename@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  return { conn, p, main, two, adminId }
}

function customer(conn: Database.Database, channelId: number, publicId: string) {
  const id = Number(
    conn
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
         VALUES (?, ?, ?, 'checkout', 'active', ?, ?)`,
      )
      .run(publicId, `${publicId}@example.com`, `${publicId}@example.com`, NOW, NOW)
      .lastInsertRowid,
  )
  conn
    .prepare("INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)")
    .run(id, channelId, NOW)
  return { id, publicId }
}

function tag(conn: Database.Database, customerId: number, value: string) {
  conn.prepare("INSERT INTO customer_tags (customer_id, tag) VALUES (?, ?)").run(customerId, value)
}

function tags(conn: Database.Database, customerId: number): string[] {
  return conn
    .prepare("SELECT tag FROM customer_tags WHERE customer_id = ? ORDER BY tag")
    .pluck()
    .all(customerId) as string[]
}

function ctx(p: Platform, channelId: number, adminId: number) {
  return {
    platform: p,
    now: NOW,
    actor: { type: "admin" as const, id: adminId, permissions: new Set<string>() },
    requestId: "req_rename",
    channelId,
  }
}

describe("rename customer tag", () => {
  it("renames, audits once and is idempotent", async () => {
    const { conn, p, main, adminId } = await setup()
    const c = ctx(p, main, adminId)
    const vip = customer(conn, main, "cus_r1")
    tag(conn, vip.id, "vip")

    expect(await renameCustomerTag(c, { from: " VIP ", to: "priority" })).toEqual({
      changed: 1,
      skipped: 0,
    })
    expect(tags(conn, vip.id)).toEqual(["priority"])
    expect(
      conn
        .prepare("SELECT count(*) FROM audit_log WHERE action = 'customers:tag.rename'")
        .pluck()
        .get(),
    ).toBe(1)

    expect(await renameCustomerTag(c, { from: "vip", to: "priority" })).toEqual({
      changed: 0,
      skipped: 0,
    })
  })

  it("merges into an existing tag by dropping the duplicate row", async () => {
    const { conn, p, main, adminId } = await setup()
    const c = ctx(p, main, adminId)
    const vip = customer(conn, main, "cus_r2")
    tag(conn, vip.id, "vip")
    tag(conn, vip.id, "priority")

    expect(await renameCustomerTag(c, { from: "vip", to: "priority" })).toEqual({
      changed: 1,
      skipped: 0,
    })
    expect(tags(conn, vip.id)).toEqual(["priority"])
  })

  it("skips a customer already at the tag limit that lacks the target", async () => {
    const { conn, p, main, adminId } = await setup()
    const c = ctx(p, main, adminId)
    const full = customer(conn, main, "cus_full")
    tag(conn, full.id, "legacy")
    for (let i = 1; i < CUSTOMER_TAG_LIMIT; i += 1) tag(conn, full.id, `t${i}`)
    const room = customer(conn, main, "cus_room")
    tag(conn, room.id, "legacy")

    expect(await renameCustomerTag(c, { from: "legacy", to: "modern" })).toEqual({
      changed: 1,
      skipped: 1,
    })
    expect(tags(conn, full.id)).toContain("legacy")
    expect(tags(conn, full.id)).not.toContain("modern")
    expect(tags(conn, room.id)).toEqual(["modern"])
  })

  it("leaves another channel's customers untouched", async () => {
    const { conn, p, main, two, adminId } = await setup()
    const c = ctx(p, main, adminId)
    const inside = customer(conn, main, "cus_in")
    const outside = customer(conn, two, "cus_out")
    tag(conn, inside.id, "vip")
    tag(conn, outside.id, "vip")

    await renameCustomerTag(c, { from: "vip", to: "priority" })
    expect(tags(conn, inside.id)).toEqual(["priority"])
    expect(tags(conn, outside.id)).toEqual(["vip"])
    expect(conn.prepare("SELECT public_id FROM customers").all()).toHaveLength(2)
  })

  it("rejects equal, invalid or empty tags", async () => {
    const { p, main, adminId } = await setup()
    const c = ctx(p, main, adminId)
    for (const input of [
      { from: " VIP ", to: "vip" },
      { from: "vip", to: "bad tag" },
      { from: "", to: "vip" },
      { from: "vip", to: "x".repeat(41) },
    ]) {
      await expect(renameCustomerTag(c, input)).rejects.toMatchObject({ code: "INVALID_INPUT" })
    }
  })

  it("lists channel tags with counts, most used first", async () => {
    const { conn, p, main, two } = await setup()
    const a = customer(conn, main, "cus_l1")
    const b = customer(conn, main, "cus_l2")
    const outside = customer(conn, two, "cus_l3")
    tag(conn, a.id, "vip")
    tag(conn, b.id, "vip")
    tag(conn, a.id, "wholesale")
    tag(conn, outside.id, "vip")
    tag(conn, outside.id, "elsewhere")

    expect(await listAdminCustomerTags(p, main)).toEqual([
      { tag: "vip", customerCount: 2 },
      { tag: "wholesale", customerCount: 1 },
    ])
  })
})

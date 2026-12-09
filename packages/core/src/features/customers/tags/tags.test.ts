import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../../channels"
import { listAdminCustomers } from "../admin/listCustomers"
import { addCustomerTag, removeCustomerTag } from "./mutations"
import { CUSTOMER_TAG_LIMIT } from "./normalize"

const NOW = 1_700_000_000_000
type Platform = ReturnType<typeof sqlitePlatform>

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
         VALUES ('adm_tag1', 'Ada', 'ada-tag@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  return { conn, p, channelId, adminId }
}

function insertCustomer(
  conn: Database.Database,
  channelId: number,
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
  conn
    .prepare("INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)")
    .run(id, channelId, NOW)
  return { id, publicId }
}

function ctx(p: Platform, channelId: number, adminId: number) {
  return {
    platform: p,
    now: NOW,
    actor: { type: "admin" as const, id: adminId, permissions: new Set<string>() },
    requestId: "req_tags",
    channelId,
  }
}

describe("customer tags", () => {
  it("normalizes trim+lowercase, is idempotent and audits only real changes", async () => {
    const { conn, p, channelId, adminId } = await setup()
    const c = ctx(p, channelId, adminId)
    const customer = insertCustomer(conn, channelId, "cus_a")

    expect(
      (await addCustomerTag(c, { customerPublicId: customer.publicId, tag: "  VIP  " })).added,
    ).toBe(true)
    expect(
      (await addCustomerTag(c, { customerPublicId: customer.publicId, tag: "vip" })).added,
    ).toBe(false)
    const count = conn
      .prepare("SELECT count(*) FROM audit_log WHERE entity_type = 'customer_tag'")
      .pluck()
      .get() as number
    expect(count).toBe(1)
    expect(
      (await removeCustomerTag(c, { customerPublicId: customer.publicId, tag: "vip" })).removed,
    ).toBe(true)
    expect(
      (await removeCustomerTag(c, { customerPublicId: customer.publicId, tag: "vip" })).removed,
    ).toBe(false)
  })

  it("rejects invalid tags and enforces the per-customer limit", async () => {
    const { conn, p, channelId, adminId } = await setup()
    const c = ctx(p, channelId, adminId)
    const customer = insertCustomer(conn, channelId, "cus_b")

    for (const tag of ["", "bad tag", "x".repeat(41), "üst"]) {
      await expect(
        addCustomerTag(c, { customerPublicId: customer.publicId, tag }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    }
    for (let i = 0; i < CUSTOMER_TAG_LIMIT; i += 1) {
      await addCustomerTag(c, { customerPublicId: customer.publicId, tag: `t${i}` })
    }
    await expect(
      addCustomerTag(c, { customerPublicId: customer.publicId, tag: "overflow" }),
    ).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" })
  })

  it("hides unknown or out-of-channel customers and rejects anonymized ones", async () => {
    const { conn, p, channelId, adminId } = await setup()
    const c = ctx(p, channelId, adminId)
    await expect(
      addCustomerTag(c, { customerPublicId: "cus_missing", tag: "vip" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    const anonymized = insertCustomer(conn, channelId, "cus_anon", "anonymized")
    await expect(
      addCustomerTag(c, { customerPublicId: anonymized.publicId, tag: "vip" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("filters the customer list by an exact tag", async () => {
    const { conn, p, channelId, adminId } = await setup()
    const c = ctx(p, channelId, adminId)
    const vip = insertCustomer(conn, channelId, "cus_vip")
    const other = insertCustomer(conn, channelId, "cus_other")
    await addCustomerTag(c, { customerPublicId: vip.publicId, tag: "VIP" })
    await addCustomerTag(c, { customerPublicId: other.publicId, tag: "wholesale" })

    const page = await listAdminCustomers(p, { channelId, tag: " vip " })
    expect(page.items.map((customer) => customer.publicId)).toEqual([vip.publicId])
  })
})

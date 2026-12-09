import { describe, expect, it } from "vitest"
import {
  addConsent,
  addGroupMember,
  addNote,
  addTag,
  insertAddress,
  insertCart,
  insertCustomer,
  insertGroup,
  insertOrder,
  NOW,
  type Setup,
  setup,
} from "./__testing__/seed"
import { mergeCustomers } from "./mergeCustomers"

function signIn(s: Setup, customerId: number, n: number): number {
  const userId = Number(
    s.conn
      .prepare(
        `INSERT INTO users (name, email, email_verified, session_version, created_at, updated_at)
         VALUES ('U', ?, 1, 0, ?, ?)`,
      )
      .run(`user-merge${n}@example.com`, NOW, NOW).lastInsertRowid,
  )
  s.conn.prepare("UPDATE customers SET user_id = ? WHERE id = ?").run(userId, customerId)
  s.conn
    .prepare(
      `INSERT INTO sessions (user_id, token, expires_at, customer_id, group_ids, price_list_ids,
         session_version, created_at, updated_at) VALUES (?, ?, ?, ?, '[]', '[]', 0, ?, ?)`,
    )
    .run(userId, `tok_merge${n}`, NOW + 86_400_000, customerId, NOW, NOW)
  return userId
}

const owned = (s: Setup, table: string, customerId: number): number =>
  s.conn
    .prepare(`SELECT count(*) FROM ${table} WHERE customer_id = ?`)
    .pluck()
    .get(customerId) as number

describe("mergeCustomers", () => {
  it("moves every row to the keeper, dedupes link rows and retires the source", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId, s.otherChannelId] })
    insertAddress(s, keep.id, 1)
    insertAddress(s, merge.id, 2)
    s.conn
      .prepare("UPDATE customers SET default_shipping_address_id = ? WHERE id = ?")
      .run(
        s.conn.prepare("SELECT id FROM addresses WHERE public_id = 'adr_merge2'").pluck().get(),
        merge.id,
      )
    insertOrder(s, s.channelId, merge.id, 1)
    insertOrder(s, s.otherChannelId, merge.id, 2)
    insertCart(s, s.channelId, merge.id, 1)
    const vip = insertGroup(s, "vip")
    const wholesale = insertGroup(s, "wholesale")
    addGroupMember(s, vip, keep.id)
    addGroupMember(s, vip, merge.id)
    addGroupMember(s, wholesale, merge.id)
    addTag(s, keep.id, "vip")
    addTag(s, merge.id, "vip")
    addTag(s, merge.id, "wholesale")
    addNote(s, merge.id, 1)
    addConsent(s, merge.id)
    const keepUser = signIn(s, keep.id, 1)
    const mergeUser = signIn(s, merge.id, 2)

    const { counts } = await mergeCustomers(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
      now: NOW + 1,
    })

    expect(counts).toMatchObject({ orders: 2, carts: 1, addresses: 1, tags: 2, notes: 1 })
    for (const table of ["orders", "carts", "addresses", "customer_notes", "consents"]) {
      expect(owned(s, table, merge.id)).toBe(0)
    }
    expect(owned(s, "orders", keep.id)).toBe(2)
    expect(owned(s, "addresses", keep.id)).toBe(2)
    // Orders are untouched apart from the owner.
    const order = s.conn
      .prepare("SELECT total_gross, state, channel_id FROM orders WHERE public_id = 'ord_merge2'")
      .get()
    expect(order).toEqual({ total_gross: 1000, state: "placed", channel_id: s.otherChannelId })
    const tags = s.conn
      .prepare("SELECT tag FROM customer_tags WHERE customer_id = ? ORDER BY tag")
      .pluck()
      .all(keep.id)
    expect(tags).toEqual(["vip", "wholesale"])
    expect(owned(s, "customer_tags", merge.id)).toBe(0)
    expect(owned(s, "customer_group_members", keep.id)).toBe(2)
    expect(owned(s, "customer_group_members", merge.id)).toBe(0)
    // Channel links are copied; the source keeps its own so it stays visible as merged.
    expect(owned(s, "customer_channels", keep.id)).toBe(2)
    expect(owned(s, "customer_channels", merge.id)).toBe(2)

    const keeper = s.conn
      .prepare("SELECT default_shipping_address_id AS d FROM customers WHERE id = ?")
      .get(keep.id) as { d: number }
    expect(keeper.d).toBeGreaterThan(0)
    const source = s.conn
      .prepare(
        "SELECT merged_into, state, default_shipping_address_id AS d FROM customers WHERE id = ?",
      )
      .get(merge.id)
    expect(source).toEqual({ merged_into: keep.id, state: "disabled", d: null })

    // The source can no longer sign in: sessions are gone and its account version moved.
    expect(owned(s, "sessions", merge.id)).toBe(0)
    expect(owned(s, "sessions", keep.id)).toBe(1)
    const version = (id: number) =>
      s.conn.prepare("SELECT session_version FROM users WHERE id = ?").pluck().get(id)
    expect(version(mergeUser)).toBe(1)
    expect(version(keepUser)).toBe(1)
  })

  it("writes one audit row without personal data", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })
    addTag(s, merge.id, "vip")

    await mergeCustomers(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })

    const rows = s.conn
      .prepare("SELECT action, entity_public_id, after FROM audit_log WHERE action = ?")
      .all("customers:merge") as { action: string; entity_public_id: string; after: string }[]
    expect(rows).toHaveLength(1)
    expect(rows[0]?.entity_public_id).toBe(keep.publicId)
    const after = JSON.parse(rows[0]?.after ?? "{}")
    expect(after).toMatchObject({ mergedFrom: merge.publicId, moved: { tags: 1 } })
    expect(rows[0]?.after).not.toContain("@")
  })
})

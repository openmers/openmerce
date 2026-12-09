import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../../../channels"

export const NOW = 1_700_000_000_000
let seq = 0

export type Setup = {
  conn: Database.Database
  platform: ReturnType<typeof sqlitePlatform>
  channelId: number
  otherChannelId: number
  adminId: number
  paymentMethodId: number
}

export async function setup(): Promise<Setup> {
  const conn = openTestDb()
  const platform = sqlitePlatform(conn)
  await createDefaultChannel(
    platform,
    { publicId: "chn_main", code: "main", domain: "shop.test" },
    NOW,
  )
  const channelId = conn
    .prepare("SELECT id FROM channels WHERE code = 'main'")
    .pluck()
    .get() as number
  const otherChannelId = insertChannel(conn, "other")
  const adminId = Number(
    conn
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_merge1', 'Ada', 'ada-merge@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  const paymentMethodId = Number(
    conn
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES ('pm_merge', 'Merge', 0, 'manual', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  return { conn, platform, channelId, otherChannelId, adminId, paymentMethodId }
}

function insertChannel(conn: Database.Database, code: string): number {
  return Number(
    conn
      .prepare(
        `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
         VALUES (?, ?, 'USD', '["USD"]', '["en"]', ?, ?)`,
      )
      .run(`chn_${code}`, code, NOW, NOW).lastInsertRowid,
  )
}

export function insertCustomer(
  conn: Database.Database,
  input: { channelIds: number[]; state?: string; verified?: boolean; mergedInto?: number | null },
) {
  const publicId = `cus_merge${++seq}`
  const id = Number(
    conn
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, source, state,
           email_verified_at, merged_into, created_at, updated_at)
         VALUES (?, ?, ?, 'checkout', ?, ?, ?, ?, ?)`,
      )
      .run(
        publicId,
        `${publicId}@example.com`,
        `${publicId}@example.com`,
        input.state ?? "active",
        input.verified ? NOW : null,
        input.mergedInto ?? null,
        NOW,
        NOW,
      ).lastInsertRowid,
  )
  for (const channelId of input.channelIds) {
    conn
      .prepare(
        "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(id, channelId, NOW)
  }
  return { id, publicId }
}

export function insertOrder(s: Setup, channelId: number, customerId: number, n: number): void {
  const reservationId = Number(
    s.conn
      .prepare(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      )
      .run(`rsv_merge${n}`, channelId, s.paymentMethodId, NOW, NOW, NOW).lastInsertRowid,
  )
  s.conn
    .prepare(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, state,
         payment_status, lang, placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'USD', 1000, 0, 1000, 0, 0, 'placed', 'paid', 'en', ?, ?)`,
    )
    .run(`ord_merge${n}`, `M-${n}`, channelId, customerId, reservationId, NOW, NOW)
}

export function insertCart(s: Setup, channelId: number, customerId: number, n: number): void {
  s.conn
    .prepare(
      `INSERT INTO carts (public_id, channel_id, customer_id, currency, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, 'USD', ?, ?, ?)`,
    )
    .run(`crt_merge${n}`, channelId, customerId, NOW + 86_400_000, NOW, NOW)
}

export function insertAddress(s: Setup, customerId: number, n: number): void {
  s.conn
    .prepare(
      `INSERT INTO addresses (public_id, customer_id, address_line1, city, country, created_at, updated_at)
       VALUES (?, ?, 'One Way', 'Berlin', 'DE', ?, ?)`,
    )
    .run(`adr_merge${n}`, customerId, NOW, NOW)
}

export function insertGroup(s: Setup, name: string): number {
  return Number(
    s.conn
      .prepare(
        `INSERT INTO customer_groups (public_id, name, kind, affects_commerce, created_at, updated_at)
         VALUES (?, ?, 'manual', 0, ?, ?)`,
      )
      .run(`cgr_${name}`, name, NOW, NOW).lastInsertRowid,
  )
}

export function addGroupMember(s: Setup, groupId: number, customerId: number): void {
  s.conn
    .prepare(
      "INSERT INTO customer_group_members (group_id, customer_id, source, added_at) VALUES (?, ?, 'manual', ?)",
    )
    .run(groupId, customerId, NOW)
}

export function addTag(s: Setup, customerId: number, tag: string): void {
  s.conn.prepare("INSERT INTO customer_tags (customer_id, tag) VALUES (?, ?)").run(customerId, tag)
}

export function addNote(s: Setup, customerId: number, n: number): void {
  s.conn
    .prepare(
      `INSERT INTO customer_notes (public_id, customer_id, author_id, body, created_at, updated_at)
       VALUES (?, ?, ?, 'note', ?, ?)`,
    )
    .run(`cnt_merge${n}`, customerId, s.adminId, NOW, NOW)
}

export function addConsent(s: Setup, customerId: number): void {
  s.conn
    .prepare(
      `INSERT INTO consents (customer_id, channel, purpose, status, source, created_at)
       VALUES (?, 'email', 'marketing', 'granted', 'checkout', ?)`,
    )
    .run(customerId, NOW)
}

export function seedPair(s: Setup) {
  const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
  const merge = insertCustomer(s.conn, { channelIds: [s.channelId, s.otherChannelId] })
  return { keep, merge }
}

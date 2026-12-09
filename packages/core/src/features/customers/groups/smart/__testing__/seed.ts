import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../../__testing__/sqlitePlatform"

// Minimal fixtures for smart-group compiler tests: real SQLite, no feature imports.

export const NOW = 1_700_000_000_000
export const DAY = 86_400_000
let seq = 0

export type Setup = {
  conn: Database.Database
  platform: ReturnType<typeof sqlitePlatform>
  channelId: number
  otherChannelId: number
  paymentMethodId: number
}

export async function setup(): Promise<Setup> {
  const conn = openTestDb()
  const platform = sqlitePlatform(conn)
  const channelId = insertChannel(conn, "main")
  const otherChannelId = insertChannel(conn, "other")
  const paymentMethodId = Number(
    conn
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES ('pm_smart', 'Smart', 0, 'manual', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  return { conn, platform, channelId, otherChannelId, paymentMethodId }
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
  input: { createdAt?: number; verified?: boolean; source?: string } = {},
): number {
  const publicId = `cus_smart${++seq}`
  return Number(
    conn
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, source, state,
           email_verified_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
      )
      .run(
        publicId,
        `${publicId}@example.com`,
        `${publicId}@example.com`,
        input.source ?? "checkout",
        input.verified ? NOW : null,
        input.createdAt ?? NOW,
        NOW,
      ).lastInsertRowid,
  )
}

export function insertOrder(
  s: Setup,
  input: {
    customerId: number
    placedAt?: number
    gross?: number
    paymentStatus?: string
    state?: string
    currency?: string
    channelId?: number
  },
): void {
  const n = ++seq
  const channelId = input.channelId ?? s.channelId
  const reservationId = Number(
    s.conn
      .prepare(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      )
      .run(`rsv_smart${n}`, channelId, s.paymentMethodId, NOW, NOW, NOW).lastInsertRowid,
  )
  s.conn
    .prepare(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, state,
         payment_status, lang, placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?, 'en', ?, ?)`,
    )
    .run(
      `ord_smart${n}`,
      `S-${n}`,
      channelId,
      input.customerId,
      reservationId,
      input.currency ?? "USD",
      input.gross ?? 1000,
      input.gross ?? 1000,
      input.state ?? "placed",
      input.paymentStatus ?? "paid",
      input.placedAt ?? NOW,
      NOW,
    )
}

export function addTag(s: Setup, customerId: number, tag: string): void {
  s.conn.prepare("INSERT INTO customer_tags (customer_id, tag) VALUES (?, ?)").run(customerId, tag)
}

export function insertGroup(s: Setup, name: string): number {
  return Number(
    s.conn
      .prepare(
        `INSERT INTO customer_groups (public_id, name, kind, affects_commerce, created_at, updated_at)
         VALUES (?, ?, 'manual', 0, ?, ?)`,
      )
      .run(`cgr_smart_${name}`, name, NOW, NOW).lastInsertRowid,
  )
}

export function addGroupMember(s: Setup, groupId: number, customerId: number): void {
  s.conn
    .prepare(
      "INSERT INTO customer_group_members (group_id, customer_id, source, added_at) VALUES (?, ?, 'manual', ?)",
    )
    .run(groupId, customerId, NOW)
}

export function setConsent(
  s: Setup,
  customerId: number,
  channel: string,
  purpose: string,
  status: string,
): void {
  s.conn
    .prepare(
      `INSERT INTO customer_consent_state (customer_id, channel, purpose, status, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(customerId, channel, purpose, status, NOW)
}

export function setDefaultShippingCountry(s: Setup, customerId: number, country: string): void {
  const addressId = Number(
    s.conn
      .prepare(
        `INSERT INTO addresses (public_id, customer_id, address_line1, city, country, created_at, updated_at)
         VALUES (?, ?, 'One Way', 'Berlin', ?, ?, ?)`,
      )
      .run(`adr_smart${++seq}`, customerId, country, NOW, NOW).lastInsertRowid,
  )
  s.conn
    .prepare("UPDATE customers SET default_shipping_address_id = ? WHERE id = ?")
    .run(addressId, customerId)
}

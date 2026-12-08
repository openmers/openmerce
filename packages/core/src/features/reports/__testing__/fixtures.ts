import type Database from "better-sqlite3"
import type { JobContext, JobHandler, OutboxJob } from "../../../jobs/types"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { settle } from "../../checkout"
import { createReportHandlers } from "../handlers"

/** 23:30 UTC on 2026-01-01 is already the next day in Europe/Istanbul (UTC+3). */
export const NOW = Date.UTC(2026, 0, 1, 23, 30)
export const DAY = "2026-01-02"

export type Seed = ReturnType<typeof seed>

export function seed(db: Database.Database) {
  const run = (text: string, ...args: unknown[]) =>
    Number(db.prepare(text).run(...args).lastInsertRowid)
  const channel = run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs,
       timezone, created_at, updated_at)
     VALUES ('chn_main', 'main', 'USD', '["USD","EUR"]', 'en', '["en"]', 'Europe/Istanbul', ?, ?)`,
    NOW,
    NOW,
  )
  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const method = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('fake', 'Fake', 0, 'fake', ?, ?)`,
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  const variant = run(
    `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
     VALUES ('var_1', ?, 'SKU-1', ?, ?, ?)`,
    product,
    tax,
    NOW,
    NOW,
  )
  const customer = run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_1', 'a@example.com', 'a@example.com', 'checkout', ?, ?)`,
    NOW,
    NOW,
  )
  return { db, channel, method, product, variant, customer }
}

/** Snapshot with a single line (no discount, no shipping, no allocation); unit prices. */
function snapshot(s: Seed, currency: string, quantity: number, unitNet: number, unitGross: number) {
  const net = unitNet * quantity
  const gross = unitGross * quantity
  return {
    currency,
    customerId: s.customer,
    companyId: null,
    lines: [
      {
        key: "l1",
        lineId: 1,
        variantId: s.variant,
        productId: s.product,
        quantity,
        priceList: "base",
        priceType: "base",
        includesTax: false,
        baseUnitPrice: unitGross,
        surcharge: 0,
        unitPrice: unitGross,
        amount: gross,
        taxCategoryId: 1,
        personalized: false,
        discount: 0,
        net,
        tax: gross - net,
        gross,
        taxRateIds: [],
      },
    ],
    shipping: {
      needsShipping: false,
      methodId: null,
      amount: 0,
      discount: 0,
      net: 0,
      tax: 0,
      gross: 0,
    },
    promotions: [],
    adjustments: [],
    totals: { subtotal: net, discount: 0, net, tax: gross - net, gross },
    addresses: { shipping: null, billing: null },
    allocation: [],
    consents: {},
    legalPolicyVersion: null,
  }
}

export async function placeOrder(
  s: Seed,
  currency: string,
  quantity: number,
  unitNet: number,
  unitGross: number,
) {
  const platform = sqlitePlatform(s.db)
  const publicId = `rsv_${currency}`
  s.db
    .prepare(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
         payment_method_id, status, expires_at, created_at, updated_at)
       VALUES (?, 0, ?, ?, ?, 'active', ?, ?, ?)`,
    )
    .run(
      publicId,
      s.channel,
      JSON.stringify(snapshot(s, currency, quantity, unitNet, unitGross)),
      s.method,
      NOW,
      NOW,
      NOW,
    )
  const result = await settle(
    { platform, now: NOW },
    {
      reservationPublicId: publicId,
      payment: {
        amount: unitGross * quantity,
        currency,
        reference: `ref_${currency}`,
        state: "settled",
      },
    },
  )
  return { platform, orderPublicId: result.orderPublicId }
}

type OutboxRow = {
  id: number
  public_id: string
  kind: string
  event: string
  payload: string
  attempts: number
}

export function jobOf(s: Seed, event: string, orderPublicId?: string): OutboxJob {
  const rows = s.db
    .prepare(
      "SELECT id, public_id, kind, event, payload, attempts FROM outbox WHERE event = ? ORDER BY id",
    )
    .all(event) as OutboxRow[]
  const row = orderPublicId
    ? rows.find(
        (candidate) =>
          (JSON.parse(candidate.payload) as { order?: string }).order === orderPublicId,
      )
    : rows[0]
  if (!row) throw new Error(`no outbox row for ${event}`)
  return {
    id: row.id,
    publicId: row.public_id,
    kind: row.kind as OutboxJob["kind"],
    topic: row.event,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    appInstallationId: null,
    attempts: row.attempts,
  }
}

export function handlerFor(topic: string): JobHandler {
  const handler = createReportHandlers()[topic]
  if (!handler) throw new Error(`no report handler for ${topic}`)
  return handler
}

export async function deliver(
  s: Seed,
  ctx: JobContext,
  event: string,
  times = 1,
  orderPublicId?: string,
) {
  const job = jobOf(s, event, orderPublicId)
  const handler = handlerFor(event)
  for (let i = 0; i < times; i++) await handler(job, ctx)
}

export const salesRow = (s: Seed, currency: string) =>
  s.db
    .prepare("SELECT * FROM stats_daily_sales WHERE day = ? AND channel_id = ? AND currency = ?")
    .get(DAY, s.channel, currency) as Record<string, number> | undefined

export const productRow = (s: Seed, currency: string) =>
  s.db
    .prepare(
      "SELECT * FROM stats_daily_products WHERE day = ? AND channel_id = ? AND currency = ? AND variant_id = ?",
    )
    .get(DAY, s.channel, currency, s.variant) as Record<string, number> | undefined

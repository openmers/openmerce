import { seedProducts } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { anonymizeCustomer } from "../customers/admin/anonymizeCustomer"
import { exportCustomerData } from "../customers/export/exportCustomerData"
import { insertCustomer, NOW, setup } from "../customers/merge/__testing__/seed"
import { mergeCustomers } from "../customers/merge/mergeCustomers"
import { listBackInStockDemand } from "./admin"
import { setBackInStockEnabled } from "./settings"
import { BACK_IN_STOCK_LIMITS, subscribeBackInStock } from "./subscribe"

type V = { id: number; publicId: string }

async function bisSetup(opts: { enabled?: boolean; count?: number } = {}) {
  const s = await setup()
  seedProducts(s.conn, { channelId: s.channelId, count: opts.count ?? 2 })
  const variants = s.conn
    .prepare("SELECT id, public_id AS publicId FROM product_variants ORDER BY id")
    .all() as [V, V, ...V[]]
  // Every seeded variant is sold out unless a test restocks it.
  s.conn.prepare("UPDATE stock_levels SET on_hand = 0, reserved = 0, safety = 0").run()
  if (opts.enabled !== false) await setBackInStockEnabled(s.platform, true, NOW, { type: "system" })
  const subscribe = (variantId: string, email: string, customerId?: number) =>
    subscribeBackInStock(
      s.platform,
      { channelId: s.channelId, variantId, email, locale: "en", customerId },
      NOW,
    )
  const rows = () =>
    s.conn
      .prepare(
        "SELECT variant_id, email, customer_id, notified_at FROM bia_back_in_stock_subscriptions ORDER BY id",
      )
      .all()
  return { ...s, variants, subscribe, rows }
}

describe("back-in-stock subscriptions", () => {
  it("reads as missing while the app is disabled", async () => {
    const s = await bisSetup({ enabled: false })
    await expect(s.subscribe(s.variants[0].publicId, "a@example.com")).rejects.toMatchObject({
      code: "APP_DISABLED",
    })
    await expect(
      listBackInStockDemand(s.platform, { channelId: s.channelId, limit: 10 }),
    ).rejects.toMatchObject({ code: "APP_DISABLED" })
  })

  it("refuses a variant that can be ordered now and an unknown one", async () => {
    const s = await bisSetup()
    const v = s.variants[0]
    s.conn.prepare("UPDATE stock_levels SET on_hand = 1 WHERE variant_id = ?").run(v.id)
    await expect(s.subscribe(v.publicId, "a@example.com")).rejects.toMatchObject({
      code: "ALREADY_AVAILABLE",
    })
    s.conn.prepare("UPDATE stock_levels SET on_hand = 0 WHERE variant_id = ?").run(v.id)
    s.conn.prepare("UPDATE product_variants SET allow_backorder = 1 WHERE id = ?").run(v.id)
    await expect(s.subscribe(v.publicId, "a@example.com")).rejects.toMatchObject({
      code: "ALREADY_AVAILABLE",
    })
    await expect(s.subscribe("var_missing", "a@example.com")).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    await expect(s.subscribe(s.variants[1].publicId, "not-an-email")).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
    expect(s.rows()).toEqual([])
  })

  it("is idempotent and case-insensitive, and re-arms a notified row", async () => {
    const s = await bisSetup()
    const v = s.variants[0]
    await s.subscribe(v.publicId, " Ada@Example.com ")
    await s.subscribe(v.publicId, "ada@example.com")
    s.conn.prepare("UPDATE bia_back_in_stock_subscriptions SET notified_at = 1").run()
    await s.subscribe(v.publicId, "ADA@example.com")
    expect(s.rows()).toEqual([
      { variant_id: v.id, email: "ada@example.com", customer_id: null, notified_at: null },
    ])
    expect(await listBackInStockDemand(s.platform, { channelId: s.channelId, limit: 10 })).toEqual([
      expect.objectContaining({ variantId: v.publicId, waiting: 1 }),
    ])
  })

  it("names demand rows in the default language and falls back to the SKU", async () => {
    const s = await bisSetup()
    const [a, b] = s.variants
    await s.subscribe(a.publicId, "x@example.com")
    await s.subscribe(b.publicId, "x@example.com")
    await s.subscribe(b.publicId, "y@example.com")
    const productOf = (v: V) =>
      s.conn.prepare("SELECT product_id FROM product_variants WHERE id = ?").pluck().get(v.id)
    const defaultName = s.conn
      .prepare("SELECT name FROM product_translations WHERE product_id = ?")
      .pluck()
      .get(productOf(a))
    // Another language sorts after "en" but must still lose to the default language.
    s.conn
      .prepare(
        "INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at) VALUES (?, 'aa', 'Other', 'other', 0, 0)",
      )
      .run(productOf(a))
    s.conn.prepare("DELETE FROM product_translations WHERE product_id = ?").run(productOf(b))
    const sku = s.conn.prepare("SELECT sku FROM product_variants WHERE id = ?").pluck().get(b.id)
    expect(await listBackInStockDemand(s.platform, { channelId: s.channelId, limit: 10 })).toEqual([
      expect.objectContaining({ variantId: b.publicId, name: sku, waiting: 2 }),
      expect.objectContaining({ variantId: a.publicId, name: defaultName, waiting: 1 }),
    ])
  })

  it("caps active subscriptions per e-mail", async () => {
    const s = await bisSetup({ count: BACK_IN_STOCK_LIMITS.perEmail + 1 })
    const [last, first, ...others] = s.variants
    const rest = [first, ...others]
    for (const v of rest) await s.subscribe(v.publicId, "cap@example.com")
    await expect(s.subscribe(last.publicId, "cap@example.com")).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
    })
    // An existing row still answers idempotently at the cap, and other addresses are unaffected.
    await s.subscribe(first.publicId, "cap@example.com")
    await s.subscribe(last.publicId, "other@example.com")
    // A notified row no longer counts.
    s.conn.prepare("UPDATE bia_back_in_stock_subscriptions SET notified_at = 1 WHERE id = 1").run()
    await s.subscribe(last.publicId, "cap@example.com")
  })

  it("links only the customer's own address and follows merge, export and erasure", async () => {
    const s = await bisSetup()
    const [a, b] = s.variants
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const own = `${merge.publicId}@example.com`
    await s.subscribe(a.publicId, own.toUpperCase(), merge.id)
    await s.subscribe(b.publicId, "friend@example.com", merge.id)
    // A guest row of the keeper's address is erased with the keeper too.
    const keeperEmail = `${keep.publicId}@example.com`
    await s.subscribe(b.publicId, keeperEmail)
    expect(s.rows()).toEqual([
      { variant_id: a.id, email: own, customer_id: merge.id, notified_at: null },
      { variant_id: b.id, email: "friend@example.com", customer_id: null, notified_at: null },
      { variant_id: b.id, email: keeperEmail, customer_id: null, notified_at: null },
    ])

    await mergeCustomers(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })
    const out = await exportCustomerData(s.platform, {
      customerId: keep.id,
      channelId: s.channelId,
      now: NOW,
    })
    expect(out?.backInStock).toEqual([
      expect.objectContaining({ variantId: a.publicId, email: own, notifiedAt: null }),
    ])

    await anonymizeCustomer(s.platform, {
      customerPublicId: keep.publicId,
      channelId: s.channelId,
      now: NOW,
    })
    expect(s.rows()).toEqual([
      { variant_id: b.id, email: "friend@example.com", customer_id: null, notified_at: null },
    ])
  })
})

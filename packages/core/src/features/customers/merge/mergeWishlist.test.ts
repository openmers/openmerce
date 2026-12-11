import { seedProducts } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { insertCustomer, NOW, setup } from "./__testing__/seed"
import { mergeCustomers } from "./mergeCustomers"

const products = (s: Awaited<ReturnType<typeof setup>>): number[] =>
  s.conn.prepare("SELECT id FROM products ORDER BY id").pluck().all() as number[]

const productsOf = (s: Awaited<ReturnType<typeof setup>>, customerId: number): number[] =>
  s.conn
    .prepare("SELECT product_id FROM bia_wishlist_items WHERE customer_id = ? ORDER BY product_id")
    .pluck()
    .all(customerId) as number[]

describe("mergeCustomers favourites", () => {
  it("moves favourites to the keeper, dropping duplicates across channels and variants", async () => {
    const s = await setup()
    seedProducts(s.conn, { channelId: s.channelId, count: 3 })
    const [first, second, third] = products(s)
    const variant = s.conn
      .prepare("SELECT id FROM product_variants ORDER BY id")
      .pluck()
      .get() as number
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })

    const add = (customerId: number, productId: number, variantId: number | null, at: number) =>
      s.conn
        .prepare(
          `INSERT INTO bia_wishlist_items
             (channel_id, customer_id, product_id, variant_id, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(s.channelId, customerId, productId, variantId, at)
    // The keeper already holds two product-level favourites.
    add(keep.id, first as number, null, NOW)
    add(keep.id, second as number, null, NOW + 1)
    // The duplicate product-level rows are dropped; the variant and the third product move.
    add(merge.id, first as number, null, NOW + 2)
    add(merge.id, second as number, variant, NOW + 3)
    add(merge.id, third as number, null, NOW + 4)

    await mergeCustomers(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })

    expect(productsOf(s, keep.id)).toEqual([first, second, second, third])
    expect(productsOf(s, merge.id)).toEqual([])
    const variants = s.conn
      .prepare(
        "SELECT product_id, variant_id FROM bia_wishlist_items WHERE customer_id = ? ORDER BY id",
      )
      .all(keep.id) as { product_id: number; variant_id: number | null }[]
    expect(variants.map((row) => row.variant_id)).toEqual([null, null, variant, null])
  })

  it("respects the 200-item cap and keeps the oldest source rows that fit", async () => {
    const s = await setup()
    seedProducts(s.conn, { channelId: s.channelId, count: 205 })
    const ids = products(s)
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })

    const add = (customerId: number, productId: number, at: number) =>
      s.conn
        .prepare(
          `INSERT INTO bia_wishlist_items
             (channel_id, customer_id, product_id, variant_id, created_at)
           VALUES (?, ?, ?, NULL, ?)`,
        )
        .run(s.channelId, customerId, productId, at)

    // 199 existing keeper rows; the source's first two candidates are duplicates of them.
    for (let i = 0; i < 199; i++) add(keep.id, ids[i] as number, NOW + i)
    add(merge.id, ids[0] as number, NOW + 300)
    add(merge.id, ids[198] as number, NOW + 301)
    add(merge.id, ids[199] as number, NOW + 302)
    add(merge.id, ids[200] as number, NOW + 303)
    add(merge.id, ids[201] as number, NOW + 304)

    await mergeCustomers(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })

    // One free slot: the oldest non-duplicate source row moves, the rest are dropped.
    expect(productsOf(s, keep.id)).toHaveLength(200)
    expect(productsOf(s, keep.id)).toContain(ids[199])
    expect(productsOf(s, keep.id)).not.toContain(ids[200])
    expect(productsOf(s, merge.id)).toEqual([])
  })
})

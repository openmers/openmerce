import { describe, expect, it } from "vitest"
import { NOW, prepare } from "./__testing__/facetValuesHarness"
import { createProduct } from "./createProduct"
import { duplicateProduct } from "./duplicateProduct"
import { getProduct } from "./queries/getProduct"
import { CatalogError } from "./types"

const source = {
  status: "active" as const,
  personalization: { enabled: true, fields: [{ code: "name" }] },
  translations: [
    { lang: "en", name: "Shirt", slug: "shirt" },
    { lang: "tr", name: "Gömlek", slug: "gomlek" },
  ],
  options: [
    {
      code: "size",
      name: "Size",
      values: [
        { code: "s", name: "S" },
        { code: "m", name: "M" },
      ],
    },
  ],
  variants: [
    {
      sku: "SH-S",
      barcode: "111",
      taxCategoryCode: "standard",
      optionValues: [{ option: "size", value: "s" }],
    },
    { sku: "SH-M", taxCategoryCode: "standard", optionValues: [{ option: "size", value: "m" }] },
  ],
  facetValues: [{ facetCode: "brand", code: "acme" }],
}

async function seeded() {
  const h = await prepare()
  h.addFacet("brand")
  h.addFacetValue("brand", "acme", ["chn_main"])
  const created = await createProduct(h.ctx, source)
  const run = (sql: string, ...args: unknown[]) => h.conn.prepare(sql).run(...args)
  const variantId = (sku: string) =>
    h.conn.prepare("SELECT id FROM product_variants WHERE sku = ?").pluck().get(sku) as number
  const productId = (publicId: string) =>
    h.conn.prepare("SELECT id FROM products WHERE public_id = ?").pluck().get(publicId) as number
  const pl = run(
    `INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax, created_at, updated_at)
     VALUES ('pl_base', 'Base', (SELECT id FROM channels WHERE public_id = 'chn_main'), 'USD', 'base', 0, 1, ?, ?)`,
    NOW,
    NOW,
  ).lastInsertRowid
  run(
    "INSERT INTO prices (price_list_id, variant_id, min_qty, amount, currency, created_at, updated_at) VALUES (?, ?, 1, 1999, 'USD', ?, ?)",
    pl,
    variantId("SH-S"),
    NOW,
    NOW,
  )
  const loc = run(
    "INSERT INTO stock_locations (public_id, name, created_at, updated_at) VALUES ('loc_main', 'Main', ?, ?)",
    NOW,
    NOW,
  ).lastInsertRowid
  run(
    "INSERT INTO stock_levels (variant_id, location_id, on_hand, created_at, updated_at) VALUES (?, ?, 7, ?, ?)",
    variantId("SH-S"),
    loc,
    NOW,
    NOW,
  )
  const media = run(
    "INSERT INTO media (public_id, status, bucket, key, created_at, updated_at) VALUES ('med_1', 'ready', 'public', 'a.jpg', ?, ?)",
    NOW,
    NOW,
  ).lastInsertRowid
  run(
    "INSERT INTO product_assets (product_id, asset_id, position, created_at) VALUES (?, ?, 0, ?)",
    productId(created.publicId),
    media,
    NOW,
  )
  const col = run(
    "INSERT INTO collections (public_id, position, created_at, updated_at) VALUES ('col_1', 0, ?, ?)",
    NOW,
    NOW,
  ).lastInsertRowid
  run(
    "INSERT INTO collection_variants (collection_id, variant_id) VALUES (?, ?)",
    col,
    variantId("SH-S"),
  )
  return { h, created, variantId, productId }
}

describe("duplicateProduct", () => {
  it("copies a draft with links and prices, but no stock and no barcode", async () => {
    const { h, created, variantId, productId } = await seeded()
    const copy = await duplicateProduct(h.ctx, { publicId: created.publicId })
    expect(copy).toEqual({ publicId: expect.stringMatching(/^prod_/), version: 0 })

    const detail = await getProduct(h.ctx, copy.publicId)
    expect(detail?.status).toBe("draft")
    expect(detail?.personalization).toEqual(source.personalization)
    expect(detail?.translations.map((t) => [t.name, t.slug]).sort()).toEqual([
      ["Gömlek (copy)", "gomlek-copy"],
      ["Shirt (copy)", "shirt-copy"],
    ])
    expect(detail?.options[0]?.values.map((v) => v.name)).toEqual(["S", "M"])
    expect(detail?.variants.map((v) => [v.sku, v.barcode, v.optionValues[0]?.value])).toEqual([
      ["SH-S-copy", null, "s"],
      ["SH-M-copy", null, "m"],
    ])
    expect(detail?.facetValues).toEqual([{ facetCode: "brand", code: "acme" }])
    expect(detail?.channels).toEqual(["chn_main"])

    const one = (sql: string, ...args: unknown[]) =>
      h.conn
        .prepare(sql)
        .pluck()
        .get(...args)
    const copied = variantId("SH-S-copy")
    expect(one("SELECT amount FROM prices WHERE variant_id = ?", copied)).toBe(1999)
    expect(one("SELECT count(*) FROM stock_levels WHERE variant_id = ?", copied)).toBe(0)
    expect(one("SELECT count(*) FROM collection_variants WHERE variant_id = ?", copied)).toBe(1)
    expect(
      one("SELECT count(*) FROM product_assets WHERE product_id = ?", productId(copy.publicId)),
    ).toBe(1)
    expect(one("SELECT count(*) FROM media")).toBe(1)
    expect(one("SELECT count(*) FROM audit_log WHERE entity_public_id = ?", copy.publicId)).toBe(1)
    expect(
      one("SELECT count(*) FROM outbox WHERE dedupe_key = ?", `product:${copy.publicId}`),
    ).toBe(1)
    // The source is untouched.
    expect((await getProduct(h.ctx, created.publicId))?.variants[0]?.barcode).toBe("111")
  })

  it("picks the next free slug and SKU suffix on repeated copies and taken SKUs", async () => {
    const { h, created } = await seeded()
    await createProduct(h.ctx, {
      translations: [{ lang: "en", name: "Other", slug: "other" }],
      variants: [{ sku: "SH-M-copy", taxCategoryCode: "standard" }],
    })
    await duplicateProduct(h.ctx, { publicId: created.publicId })
    const second = await duplicateProduct(h.ctx, { publicId: created.publicId })
    const detail = await getProduct(h.ctx, second.publicId)
    expect(detail?.translations.map((t) => t.slug).sort()).toEqual([
      "gomlek-copy-2",
      "shirt-copy-2",
    ])
    expect(detail?.variants.map((v) => v.sku)).toEqual(["SH-S-copy-2", "SH-M-copy-3"])
  })

  it("a missing product is NOT_FOUND", async () => {
    const h = await prepare()
    await expect(duplicateProduct(h.ctx, { publicId: "prod_missing" })).rejects.toBeInstanceOf(
      CatalogError,
    )
  })
})

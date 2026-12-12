import { describe, expect, it } from "vitest"
import { prepare } from "./__testing__/facetValuesHarness"
import { createProduct } from "./createProduct"
import { updateProduct } from "./updateProduct"

describe("updateProduct translations", () => {
  it("keeps channel override rows and the social column of general rows", async () => {
    const h = await prepare()
    const created = await createProduct(h.ctx, {
      status: "active",
      translations: [{ lang: "en", name: "Shirt", slug: "shirt" }],
      variants: [{ sku: "SH-1", taxCategoryCode: "standard" }],
    })
    const run = (sql: string, ...args: unknown[]) => h.conn.prepare(sql).run(...args)
    const get = (sql: string) => h.conn.prepare(sql).pluck().get()
    run(`UPDATE product_translations SET social = '{"title":"Social"}'`)
    run(
      `INSERT INTO product_translations
        (product_id, lang, channel_id, name, slug, created_at, updated_at)
       SELECT product_id, 'en', (SELECT id FROM channels WHERE public_id = 'chn_main'),
        'Channel Shirt', 'channel-shirt', 1, 1 FROM product_translations`,
    )

    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: created.version,
      patch: {},
      translations: [{ lang: "en", name: "New Shirt", slug: "shirt" }],
    })

    expect(get("SELECT name FROM product_translations WHERE channel_id IS NOT NULL")).toBe(
      "Channel Shirt",
    )
    expect(get("SELECT name FROM product_translations WHERE channel_id IS NULL")).toBe("New Shirt")
    expect(get("SELECT social FROM product_translations WHERE channel_id IS NULL")).toBe(
      '{"title":"Social"}',
    )
  })
})

import { type CreateProductInput, createProduct, getProduct, updateProduct } from "@openmers/core"
import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../../../packages/core/src/features/__testing__/sqlitePlatform"
import { catalogCtx, seedChannel, seedTaxCategory } from "./helpers"

describeOnTargets("catalog slugs", (getDb) => {
  const prepare = async () => {
    const p = sqlitePlatform(getDb())
    const channel = await seedChannel(p)
    seedTaxCategory(getDb())
    return { ctx: catalogCtx(p, channel) }
  }

  it("generates a slug from a Turkish name when the slug is omitted", async () => {
    const { ctx } = await prepare()
    const created = await createProduct(ctx, {
      translations: [{ lang: "tr", name: "Kırmızı İnce Şağ Gömlek Ütü" }],
      variants: [{ sku: "TR-1", taxCategoryCode: "standard" }],
    })
    const detail = await getProduct(ctx, created.publicId)
    expect(detail?.translations[0]?.slug).toBe("kirmizi-ince-sag-gomlek-utu")
  })

  it("suffixes generated slugs -2, -3 so two same-named products both succeed", async () => {
    const { ctx } = await prepare()
    const make = (sku: string): CreateProductInput => ({
      translations: [{ lang: "en", name: "Same Name" }],
      variants: [{ sku, taxCategoryCode: "standard" }],
    })
    const first = await createProduct(ctx, make("SAME-1"))
    const second = await createProduct(ctx, make("SAME-2"))
    const slugs = await Promise.all(
      [first.publicId, second.publicId].map(
        async (publicId) => (await getProduct(ctx, publicId))?.translations[0]?.slug,
      ),
    )
    expect(slugs).toEqual(["same-name", "same-name-2"])
  })

  it("normalizes a manual slug and rejects one that normalizes to empty", async () => {
    const { ctx } = await prepare()
    const created = await createProduct(ctx, {
      translations: [{ lang: "en", name: "Name", slug: "T-Shirt 2.0 / Red" }],
      variants: [{ sku: "MAN-1", taxCategoryCode: "standard" }],
    })
    expect((await getProduct(ctx, created.publicId))?.translations[0]?.slug).toBe("t-shirt-2-0-red")
    await expect(
      createProduct(ctx, {
        translations: [{ lang: "en", name: "Bad", slug: "???" }],
        variants: [{ sku: "MAN-2", taxCategoryCode: "standard" }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("a repeated manual slug maps to CONFLICT without a suffix", async () => {
    const { ctx } = await prepare()
    const input = (sku: string): CreateProductInput => ({
      translations: [{ lang: "en", name: "C", slug: "taken" }],
      variants: [{ sku, taxCategoryCode: "standard" }],
    })
    await createProduct(ctx, input("C-1"))
    await expect(createProduct(ctx, input("C-2"))).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("keeps a stored legacy slug verbatim when the payload repeats it", async () => {
    const { ctx } = await prepare()
    const created = await createProduct(ctx, {
      translations: [{ lang: "en", name: "Legacy", slug: "legacy" }],
      variants: [{ sku: "LEG-1", taxCategoryCode: "standard" }],
    })
    // A slug stored before normalization existed must not be rewritten by a later save.
    getDb().prepare("UPDATE product_translations SET slug = 'Legacy Slug' WHERE lang = 'en'").run()
    await updateProduct(ctx, {
      publicId: created.publicId,
      version: 0,
      patch: {},
      translations: [{ lang: "en", name: "Legacy", slug: "Legacy Slug" }],
    })
    expect((await getProduct(ctx, created.publicId))?.translations[0]?.slug).toBe("Legacy Slug")
  })

  it("records the old slug on change and drops it when it is current again", async () => {
    const { ctx } = await prepare()
    const created = await createProduct(ctx, {
      translations: [{ lang: "en", name: "Alpha", slug: "alpha" }],
      variants: [{ sku: "H-1", taxCategoryCode: "standard" }],
    })
    const history = () =>
      getDb()
        .prepare("SELECT slug FROM slug_history WHERE entity_type = 'product' ORDER BY slug")
        .pluck()
        .all()
    await updateProduct(ctx, {
      publicId: created.publicId,
      version: 0,
      patch: {},
      translations: [{ lang: "en", name: "Alpha", slug: "beta" }],
    })
    expect(history()).toEqual(["alpha"])
    await updateProduct(ctx, {
      publicId: created.publicId,
      version: 1,
      patch: {},
      translations: [{ lang: "en", name: "Alpha", slug: "alpha" }],
    })
    expect(history()).toEqual(["beta"])
  })
})

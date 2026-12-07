import { describe, expect, it } from "vitest"
import { upsertMany } from "../import/upsertMany"
import { prepare, productInput, upsertEntry } from "./__testing__/facetValuesHarness"
import { createProduct } from "./createProduct"
import { updateProduct } from "./updateProduct"

describe("product facet value assignment", () => {
  it("create writes product and variant link rows in the same batch", async () => {
    const h = await prepare()
    h.addFacet("color")
    h.addFacet("size")
    h.addFacetValue("color", "red", ["chn_main"])
    h.addFacetValue("size", "m", ["chn_main"])

    const created = await createProduct(h.ctx, {
      ...productInput(),
      facetValues: [{ facetCode: "color", code: "red" }],
      variants: [
        {
          sku: "SKU-1",
          taxCategoryCode: "standard",
          facetValues: [{ facetCode: "size", code: "m" }],
        },
      ],
    })
    expect(await h.links(created.publicId)).toEqual({
      product: ["color:red"],
      variant: ["size:m"],
    })
    expect(h.conn.prepare("SELECT count(*) FROM product_facet_values").pluck().get()).toBe(1)
    expect(h.conn.prepare("SELECT count(*) FROM variant_facet_values").pluck().get()).toBe(1)
    const changed = h.conn
      .prepare("SELECT count(*) FROM outbox WHERE event = 'product.changed'")
      .pluck()
      .get()
    expect(changed).toBe(1)
  })

  it("rejects unknown and duplicate pairs before writing", async () => {
    const h = await prepare()
    h.addFacet("color")
    h.addFacetValue("color", "red", ["chn_main"])

    await expect(
      createProduct(h.ctx, productInput("SKU-1", [{ facetCode: "color", code: "missing" }])),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      createProduct(
        h.ctx,
        productInput("SKU-1", [
          { facetCode: "color", code: "red" },
          { facetCode: "color", code: "red" },
        ]),
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(h.conn.prepare("SELECT count(*) FROM products").pluck().get()).toBe(0)
    expect(h.conn.prepare("SELECT count(*) FROM product_facet_values").pluck().get()).toBe(0)
  })

  it("rejects a value assigned only to another channel unless it is already attached", async () => {
    const h = await prepare()
    h.addFacet("color")
    h.addFacetValue("color", "red", ["chn_main"])
    h.addFacetValue("color", "blue", ["chn_second"])

    await expect(
      createProduct(h.ctx, productInput("SKU-1", [{ facetCode: "color", code: "blue" }])),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    const created = await createProduct(
      h.ctx,
      productInput("SKU-1", [{ facetCode: "color", code: "red" }]),
    )
    // The value is already attached; moving its channel away must not block re-sending the same set.
    h.setFacetValueChannels("color", "red", ["chn_second"])
    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: 0,
      facetValues: [{ facetCode: "color", code: "red" }],
      patch: {},
    })
    expect(await h.links(created.publicId)).toEqual({ product: ["color:red"], variant: [] })

    await expect(
      updateProduct(h.ctx, {
        publicId: created.publicId,
        version: 1,
        facetValues: [{ facetCode: "color", code: "blue" }],
        patch: {},
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(await h.links(created.publicId)).toEqual({ product: ["color:red"], variant: [] })
  })

  it("update replaces, clears and keeps on omission", async () => {
    const h = await prepare()
    h.addFacet("color")
    h.addFacetValue("color", "red", ["chn_main"])
    h.addFacetValue("color", "green", ["chn_main"])
    const created = await createProduct(
      h.ctx,
      productInput("SKU-1", [{ facetCode: "color", code: "red" }]),
    )

    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: 0,
      facetValues: [{ facetCode: "color", code: "green" }],
      patch: {},
    })
    expect(await h.links(created.publicId)).toEqual({ product: ["color:green"], variant: [] })

    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: 1,
      facetValues: [],
      patch: {},
    })
    expect(await h.links(created.publicId)).toEqual({ product: [], variant: [] })

    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: 2,
      facetValues: [{ facetCode: "color", code: "red" }],
      patch: {},
    })
    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: 3,
      patch: { robots: "noindex" },
    })
    expect(await h.links(created.publicId)).toEqual({ product: ["color:red"], variant: [] })
  })

  it("a losing version conflict writes no facet link", async () => {
    const h = await prepare()
    h.addFacet("color")
    h.addFacetValue("color", "red", ["chn_main"])
    h.addFacetValue("color", "green", ["chn_main"])
    const created = await createProduct(
      h.ctx,
      productInput("SKU-1", [{ facetCode: "color", code: "red" }]),
    )
    await updateProduct(h.ctx, {
      publicId: created.publicId,
      version: 0,
      facetValues: [{ facetCode: "color", code: "green" }],
      patch: {},
    })

    await expect(
      updateProduct(h.ctx, {
        publicId: created.publicId,
        version: 0,
        facetValues: [{ facetCode: "color", code: "red" }],
        patch: {},
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    expect(await h.links(created.publicId)).toEqual({ product: ["color:green"], variant: [] })
  })

  it("upsertMany applies facet values on create, reports unchanged and replaces on change", async () => {
    const h = await prepare()
    h.addFacet("color")
    h.addFacetValue("color", "red", ["chn_main"])
    h.addFacetValue("color", "green", ["chn_main"])
    const first = await upsertMany(h.ctx, [upsertEntry([{ facetCode: "color", code: "red" }])])
    const publicId = first[0]?.ok ? first[0].publicId : ""
    expect(first[0]).toMatchObject({ ok: true, status: "created" })
    expect(await h.links(publicId)).toEqual({ product: ["color:red"], variant: [] })

    const second = await upsertMany(h.ctx, [upsertEntry([{ facetCode: "color", code: "red" }])])
    expect(second[0]).toMatchObject({ ok: true, status: "unchanged", version: 0 })

    const third = await upsertMany(h.ctx, [upsertEntry([{ facetCode: "color", code: "green" }])])
    expect(third[0]).toMatchObject({ ok: true, status: "updated", version: 1 })
    expect(await h.links(publicId)).toEqual({ product: ["color:green"], variant: [] })

    const fourth = await upsertMany(h.ctx, [upsertEntry([])])
    expect(fourth[0]).toMatchObject({ ok: true, status: "updated", version: 2 })
    expect(await h.links(publicId)).toEqual({ product: [], variant: [] })
  })
})

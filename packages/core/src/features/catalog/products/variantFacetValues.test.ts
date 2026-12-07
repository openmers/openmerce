import { describe, expect, it } from "vitest"
import { addVariant } from "../variants/addVariant"
import { updateVariant } from "../variants/updateVariant"
import { prepare, productInput } from "./__testing__/facetValuesHarness"
import { createProduct } from "./createProduct"
import { getProduct } from "./queries/getProduct"

describe("variant facet value assignment", () => {
  it("variant create and update write and replace variant-level links", async () => {
    const h = await prepare()
    h.addFacet("size")
    h.addFacetValue("size", "s", ["chn_main"])
    h.addFacetValue("size", "m", ["chn_main"])
    const created = await createProduct(h.ctx, productInput())

    const added = await addVariant(h.ctx, {
      productPublicId: created.publicId,
      variant: {
        sku: "SKU-2",
        taxCategoryCode: "standard",
        facetValues: [{ facetCode: "size", code: "m" }],
      },
    })
    await updateVariant(h.ctx, {
      publicId: added.publicId,
      productPublicId: created.publicId,
      version: 0,
      patch: { facetValues: [{ facetCode: "size", code: "s" }] },
    })
    const detail = await getProduct(h.ctx, created.publicId)
    const variant = detail?.variants.find((row) => row.publicId === added.publicId)
    expect(variant?.facetValues).toEqual([{ facetCode: "size", code: "s" }])

    await updateVariant(h.ctx, {
      publicId: added.publicId,
      productPublicId: created.publicId,
      version: 1,
      patch: { facetValues: [] },
    })
    const cleared = await getProduct(h.ctx, created.publicId)
    expect(cleared?.variants.find((row) => row.publicId === added.publicId)?.facetValues).toEqual(
      [],
    )
  })
})

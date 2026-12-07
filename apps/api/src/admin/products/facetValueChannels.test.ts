import { describe, expect, it } from "vitest"
import { twoChannels } from "../__testing__/twoChannels"

const EN = [{ lang: "en", name: "Color" }]

const product = (slug: string, sku: string, facetCode: string, code: string) => ({
  translations: [{ lang: "en", name: slug, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
  facetValues: [{ facetCode, code }],
})

describe("product facet value channel rule", () => {
  it("a sub-channel admin cannot attach another channel's value, only its own", async () => {
    const { asB, asOwner } = await twoChannels()

    expect((await asOwner("facets/create", { code: "color", translations: EN })).status).toBe(200)
    expect(
      (await asOwner("facets/values/create", { facetCode: "color", code: "red", translations: EN }))
        .status,
    ).toBe(200)

    const foreign = await asB("products/create", product("foreign", "W-1", "color", "red"))
    expect(foreign.status).toBe(400)
    expect(foreign.body).toMatchObject({ code: "INVALID_INPUT" })

    expect((await asB("facets/create", { code: "finish", translations: EN })).status).toBe(200)
    expect(
      (await asB("facets/values/create", { facetCode: "finish", code: "matte", translations: EN }))
        .status,
    ).toBe(200)

    const own = await asB("products/create", product("own", "W-2", "finish", "matte"))
    expect(own.status).toBe(200)
    const publicId = (own.body as { publicId: string }).publicId
    const detail = await asB("products/get", { publicId })
    expect(detail.body).toMatchObject({ facetValues: [{ facetCode: "finish", code: "matte" }] })
  })
})

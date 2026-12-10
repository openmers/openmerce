import { describe, expect, it } from "vitest"
import {
  buildCollectionCreate,
  buildCollectionUpdate,
  type CollectionDetail,
  type CollectionFormValues,
  emptyCollection,
  filterLabel,
  inheritedFilterGroups,
  mergeLangs,
  toCollectionValues,
} from "./collectionsForm"

const detail: CollectionDetail = {
  publicId: "col_1",
  version: 2,
  parentId: null,
  position: 0,
  inheritFilters: true,
  inheritedFilters: [
    {
      publicId: "col_parent",
      name: "Parent",
      filters: [{ code: "inStock", args: {} }],
    },
  ],
  robots: null,
  translations: [
    {
      lang: "en",
      name: "Summer",
      slug: "summer",
      description: null,
      seoTitle: null,
      seoDescription: null,
    },
    {
      lang: "tr",
      name: "Yaz",
      slug: "yaz",
      description: null,
      seoTitle: null,
      seoDescription: null,
    },
  ],
  channelIds: ["chn_main"],
  productPublicIds: ["prod_1"],
  createdAt: 0,
  updatedAt: 0,
}

describe("collections form", () => {
  it("merges offered languages without dropping stored ones", () => {
    expect(mergeLangs([{ lang: "tr" }, { lang: "en" }], ["en", "de", "de"])).toEqual([
      "tr",
      "en",
      "de",
    ])
  })

  it("maps a detail to values and validates create/update input", () => {
    const values = toCollectionValues(detail, ["en", "tr"])
    expect(values.translations.map((item) => item.lang)).toEqual(["en", "tr"])
    expect(values.translations[0]).toMatchObject({ name: "Summer", slug: "summer" })
    expect(values.inheritFilters).toBe(true)

    const empty = emptyCollection(["en"])
    const invalid = buildCollectionCreate(empty)
    expect(invalid.errors.form).toBeTruthy()

    const valid: CollectionFormValues = {
      ...empty,
      parentId: "",
      position: "3",
      translations: [
        {
          lang: "en",
          name: "Sale",
          slug: "sale",
          description: "",
          seoTitle: "",
          seoDescription: "",
        },
      ],
    }
    const created = buildCollectionCreate(valid)
    expect(created.errors).toEqual({})
    expect(created.input).toMatchObject({
      parentId: null,
      position: 3,
      inheritFilters: true,
      translations: [{ lang: "en", name: "Sale", slug: "sale" }],
    })

    const updated = buildCollectionUpdate(detail, values)
    expect(updated.errors).toEqual({})
    expect(updated.input).toMatchObject({ publicId: "col_1", version: 2, patch: {} })
    expect(updated.input.translations?.map((item) => item.slug)).toEqual(["summer", "yaz"])

    const toggled = buildCollectionUpdate(detail, { ...values, inheritFilters: false })
    expect(toggled.errors).toEqual({})
    expect(toggled.input.patch).toEqual({ inheritFilters: false })
  })

  it("labels inherited filters in human-readable form", () => {
    expect(filterLabel({ code: "inStock", args: {} })).toBe("In stock")
    expect(filterLabel({ code: "price_between", args: { min: 10, max: 20 } })).toBe(
      "Price between (min: 10, max: 20)",
    )
    expect(inheritedFilterGroups(detail.inheritedFilters)).toEqual([
      { parentId: "col_parent", parentName: "Parent", labels: ["In stock"] },
    ])
  })
})

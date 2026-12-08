import { describe, expect, it } from "vitest"
import {
  buildPageCreate,
  buildPageUpdate,
  emptyPage,
  mergeLangs,
  type PageDetail,
  type PageFormValues,
  toPageValues,
} from "./pagesForm"

const detail: PageDetail = {
  publicId: "pg_1",
  version: 2,
  status: "published",
  robots: null,
  translations: [
    {
      lang: "en",
      title: "About",
      slug: "about",
      bodyMd: "# Hi",
      seoTitle: null,
      seoDescription: null,
    },
    {
      lang: "tr",
      title: "Hakkinda",
      slug: "hakkinda",
      bodyMd: "",
      seoTitle: null,
      seoDescription: null,
    },
  ],
  channelIds: ["chn_main"],
  createdAt: 0,
  updatedAt: 0,
}

describe("pages form", () => {
  it("merges offered languages without dropping stored ones", () => {
    expect(mergeLangs([{ lang: "tr" }, { lang: "en" }], ["en", "de", "de"])).toEqual([
      "tr",
      "en",
      "de",
    ])
  })

  it("maps a detail to values and validates create/update input", () => {
    const values = toPageValues(detail, ["en", "tr"])
    expect(values.translations.map((item) => item.lang)).toEqual(["en", "tr"])
    expect(values.translations[0]).toMatchObject({ title: "About", slug: "about" })
    expect(values.status).toBe("published")

    const empty = emptyPage(["en"])
    expect(buildPageCreate(empty).errors.form).toBeTruthy()

    const valid: PageFormValues = {
      ...empty,
      status: "draft",
      translations: [
        {
          lang: "en",
          title: "Legal",
          slug: "legal",
          bodyMd: "Terms",
          seoTitle: "",
          seoDescription: "",
        },
      ],
    }
    const created = buildPageCreate(valid)
    expect(created.errors).toEqual({})
    expect(created.input).toMatchObject({
      status: "draft",
      translations: [{ lang: "en", title: "Legal", slug: "legal", bodyMd: "Terms" }],
    })

    const updated = buildPageUpdate(detail, values)
    expect(updated.errors).toEqual({})
    expect(updated.input).toMatchObject({ publicId: "pg_1", version: 2 })
    expect(updated.input.translations?.map((item) => item.slug)).toEqual(["about", "hakkinda"])
  })
})

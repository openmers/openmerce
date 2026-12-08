import { describe, expect, it } from "vitest"
import {
  buildTagCreate,
  buildTagUpdate,
  emptyTag,
  type PostTagDetail,
  toTagValues,
} from "./tagsForm"

const detail: PostTagDetail = {
  publicId: "ptag_1",
  version: 1,
  translations: [{ lang: "en", name: "News", slug: "news" }],
  createdAt: 0,
  updatedAt: 0,
}

describe("tags form", () => {
  it("maps a detail and validates create/update input", () => {
    const values = toTagValues(detail, ["en"])
    expect(values.translations.map((item) => item.lang)).toEqual(["en"])
    expect(values.translations[0]).toMatchObject({ name: "News", slug: "news" })

    expect(buildTagCreate(emptyTag(["en"])).errors.form).toBeTruthy()
    const created = buildTagCreate({
      translations: [{ lang: "en", name: "News", slug: "news" }],
    })
    expect(created.errors).toEqual({})
    expect(created.input.translations).toEqual([{ lang: "en", name: "News", slug: "news" }])

    const updated = buildTagUpdate(detail, values)
    expect(updated.errors).toEqual({})
    expect(updated.input).toMatchObject({ publicId: "ptag_1", version: 1 })
  })
})

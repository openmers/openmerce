import { describe, expect, it } from "vitest"
import {
  buildPostCreate,
  buildPostUpdate,
  dateInput,
  emptyPost,
  type PostDetail,
  type PostFormValues,
  toPostValues,
} from "./postsForm"

const detail: PostDetail = {
  publicId: "post_1",
  version: 2,
  status: "published",
  publishedAt: 1_700_000_000_000,
  authorName: "Ada",
  robots: null,
  translations: [
    {
      lang: "en",
      title: "Hello",
      slug: "hello",
      excerpt: "Hi",
      bodyMd: "# Body",
      seoTitle: null,
      seoDescription: null,
    },
  ],
  channelIds: ["chn_main"],
  tagIds: ["ptag_1"],
  createdAt: 0,
  updatedAt: 0,
}

describe("posts form", () => {
  it("maps a detail to values and validates create/update input", () => {
    const values = toPostValues(detail, ["en"])
    expect(values.translations.map((item) => item.lang)).toEqual(["en"])
    expect(values.translations[0]).toMatchObject({ title: "Hello", slug: "hello" })
    expect(values.publishedAt).toBe(dateInput(detail.publishedAt))
    expect(values.status).toBe("published")

    const empty = emptyPost(["en"])
    expect(buildPostCreate(empty).errors.form).toBeTruthy()

    const valid: PostFormValues = {
      ...empty,
      status: "published",
      translations: [
        {
          lang: "en",
          title: "Legal",
          slug: "legal",
          excerpt: "",
          bodyMd: "Terms",
          seoTitle: "",
          seoDescription: "",
        },
      ],
    }
    const created = buildPostCreate(valid)
    expect(created.errors).toEqual({})
    expect(created.input).toMatchObject({
      status: "published",
      translations: [{ lang: "en", title: "Legal", slug: "legal", bodyMd: "Terms" }],
    })

    const updated = buildPostUpdate(detail, values)
    expect(updated.errors).toEqual({})
    expect(updated.input).toMatchObject({
      publicId: "post_1",
      version: 2,
      patch: { authorName: "Ada" },
    })
  })
})

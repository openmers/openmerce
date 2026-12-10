import { describe, expect, it } from "vitest"
import {
  buildPostCreate,
  buildPostUpdate,
  coverMediaOptions,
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
  coverMediaId: "med_1",
  cover: { url: "https://media.test/public/cover.jpg" },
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
    expect(values.coverMediaId).toBe("med_1")

    const empty = emptyPost(["en"])
    expect(buildPostCreate(empty).input.coverMediaId).toBeNull()
    expect(buildPostCreate(empty).errors.form).toBeTruthy()

    const valid: PostFormValues = {
      ...empty,
      status: "published",
      coverMediaId: "med_2",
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
      coverMediaId: "med_2",
      translations: [{ lang: "en", title: "Legal", slug: "legal", bodyMd: "Terms" }],
    })

    const updated = buildPostUpdate(detail, values)
    expect(updated.errors).toEqual({})
    expect(updated.input).toMatchObject({
      publicId: "post_1",
      version: 2,
      patch: { authorName: "Ada", coverMediaId: "med_1" },
    })
  })

  it("offers public images and keeps a stored cover outside the page", () => {
    const options = coverMediaOptions(
      [
        { id: "med_img", mime: "image/png", image: { url: "https://media.test/public/a.png" } },
        { id: "med_pdf", mime: "application/pdf", image: null },
        { id: "med_private", mime: "image/png", image: null },
      ],
      { publicId: "med_old", url: "https://media.test/public/old.png" },
    )
    expect(options.map((item) => item.publicId)).toEqual(["med_old", "med_img"])
  })
})

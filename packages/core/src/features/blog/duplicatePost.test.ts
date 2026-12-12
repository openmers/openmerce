import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { blogHarness, count } from "./__testing__/harness"
import { createPost } from "./createPost"
import { duplicatePost } from "./duplicatePost"
import { getPost } from "./getPost"
import { listPosts } from "./listPosts"
import { setPostTags } from "./setPostTags"
import { createPostTag } from "./tags/createPostTag"

describeOnTargets("post duplicate", (getDb) => {
  it("copies translations and tags as an unpublished draft without channels", async () => {
    const s = await blogHarness(getDb())
    const source = await createPost(s.ctx, {
      status: "published",
      authorName: "Ada",
      translations: [{ lang: "en", title: "Hello", excerpt: "Short", bodyMd: "Body" }],
    })
    const tag = await createPostTag(s.ctx, { translations: [{ lang: "en", name: "News" }] })
    await setPostTags(s.ctx, { publicId: source.publicId, tagIds: [tag.publicId] })

    const first = await duplicatePost(s.ctx, { publicId: source.publicId })
    expect(first).toMatchObject({ publicId: expect.stringMatching(/^post_/), version: 0 })
    const copy = await getPost(s.ctx, first.publicId)
    expect(copy).toMatchObject({
      status: "draft",
      publishedAt: null,
      authorName: "Ada",
      channelIds: [],
      tagIds: [tag.publicId],
    })
    expect(copy?.translations.map((t) => [t.title, t.slug, t.excerpt, t.bodyMd])).toEqual([
      ["Hello (copy)", "hello-copy", "Short", "Body"],
    ])

    const second = await duplicatePost(s.ctx, { publicId: source.publicId })
    expect((await getPost(s.ctx, second.publicId))?.translations[0]?.slug).toBe("hello-copy-2")
    const listed = (await listPosts(s.ctx, { limit: 50 })).items.map((i) => i.publicId)
    expect(listed).toEqual(expect.arrayContaining([first.publicId, second.publicId]))
    expect(
      count(
        s.db,
        "audit_log",
        `entity_public_id = '${first.publicId}' AND after LIKE '%duplicatedFrom%'`,
      ),
    ).toBe(1)
  })

  it("rejects an unknown post", async () => {
    const s = await blogHarness(getDb())
    await expect(duplicatePost(s.ctx, { publicId: "post_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})

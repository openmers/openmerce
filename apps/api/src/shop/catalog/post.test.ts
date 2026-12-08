import { createPost, createPostTag, setPostTags, updatePost } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { harness } from "./catalogHarness"

const NOW = 1_700_000_000_000

type Harness = Awaited<ReturnType<typeof harness>>

function adminCtx(h: Harness) {
  return {
    platform: h.platform,
    channel: h.channel,
    actor: { type: "admin" as const, id: 1, permissions: new Set<string>(["pages:write"]) },
    now: NOW,
    requestId: "req_post",
    lang: "en",
  }
}

describe("shop catalog blog", () => {
  it("serves a published post with tags, list and tag heading", async () => {
    const h = await harness()
    const tag = await createPostTag(adminCtx(h), {
      translations: [
        { lang: "en", name: "News", slug: "news" },
        { lang: "tr", name: "Haberler", slug: "haberler" },
      ],
    })
    const created = await createPost(adminCtx(h), {
      status: "published",
      authorName: "Ada",
      translations: [
        { lang: "en", title: "Hello", slug: "hello", excerpt: "Hi" },
        { lang: "tr", title: "Merhaba", slug: "merhaba" },
      ],
    })
    await setPostTags(adminCtx(h), { publicId: created.publicId, tagIds: [tag.publicId] })

    const post = await h.call("post", { slug: "hello" })
    expect(post.status).toBe(200)
    expect(post.json).toMatchObject({
      title: "Hello",
      excerpt: "Hi",
      authorName: "Ada",
      tags: [{ name: "News", slug: "news" }],
    })
    expect(post.json.alternates).toEqual([
      { lang: "en", slug: "hello" },
      { lang: "tr", slug: "merhaba" },
    ])

    const list = await h.call("posts", { tag: "news" })
    expect(list.json.items.map((item: { slug: string }) => item.slug)).toEqual(["hello"])

    const heading = await h.call("postTag", { slug: "news" })
    expect(heading.json).toMatchObject({ name: "News", slug: "news" })
    expect((await h.get("post?slug=nope")).status).toBe(404)
  })

  it("hides drafts and resolves a renamed post slug", async () => {
    const h = await harness()
    await createPost(adminCtx(h), {
      translations: [{ lang: "en", title: "Draft", slug: "draft" }],
    })
    expect((await h.call("post", { slug: "draft" })).status).toBe(404)

    const live = await createPost(adminCtx(h), {
      status: "published",
      translations: [{ lang: "en", title: "Live", slug: "live" }],
    })
    await updatePost(adminCtx(h), {
      publicId: live.publicId,
      version: 0,
      translations: [{ lang: "en", title: "Live", slug: "current" }],
      patch: {},
    })
    const resolved = await h.call("resolveSlug", { slug: "live", kind: "post" })
    expect(resolved.json).toEqual({ slug: "current" })
    expect((await h.call("resolveSlug", { slug: "live" })).status).toBe(404)
  })
})

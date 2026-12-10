import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import {
  getShopPost,
  getShopPostTag,
  listShopPosts,
  resolvePostSlug,
  resolvePostTagSlug,
} from "../catalogIndex"
import { blogHarness, count, NOW } from "./__testing__/harness"
import { createPost } from "./createPost"
import { getPost } from "./getPost"
import { setPostChannels } from "./setPostChannels"
import { setPostTags } from "./setPostTags"
import { createPostTag } from "./tags/createPostTag"
import { getPostTag } from "./tags/getPostTag"
import { updatePostTag } from "./tags/updatePostTag"
import { updatePost } from "./updatePost"

describeOnTargets("blog admin", (getDb) => {
  it("generates, dedupes and stores post/tag slugs with history on change", async () => {
    const s = await blogHarness(getDb())
    const first = await createPost(s.ctx, {
      status: "published",
      translations: [{ lang: "en", title: "Hello World" }],
    })
    const second = await createPost(s.ctx, {
      translations: [{ lang: "en", title: "Hello World" }],
    })
    expect((await getPost(s.ctx, first.publicId))?.translations[0]?.slug).toBe("hello-world")
    expect((await getPost(s.ctx, second.publicId))?.translations[0]?.slug).toBe("hello-world-2")

    const normalized = await createPost(s.ctx, {
      translations: [{ lang: "en", title: "Legal", slug: "  Legal/Terms  " }],
    })
    expect((await getPost(s.ctx, normalized.publicId))?.translations[0]?.slug).toBe("legal-terms")

    await updatePost(s.ctx, {
      publicId: first.publicId,
      version: 0,
      translations: [{ lang: "en", title: "Hello World", slug: "hello-there" }],
      patch: {},
    })
    expect((await getPost(s.ctx, first.publicId))?.translations[0]?.slug).toBe("hello-there")
    expect(count(s.db, "slug_history", "entity_type = 'post' AND slug = 'hello-world'")).toBe(1)
    expect(
      await resolvePostSlug({ platform: s.p, channel: s.channelA, lang: "en" }, "hello-world"),
    ).toEqual({ slug: "hello-there" })

    const tag = await createPostTag(s.ctx, { translations: [{ lang: "en", name: "News" }] })
    const tag2 = await createPostTag(s.ctx, { translations: [{ lang: "en", name: "News" }] })
    expect((await getPostTag(s.ctx, tag.publicId))?.translations[0]?.slug).toBe("news")
    expect((await getPostTag(s.ctx, tag2.publicId))?.translations[0]?.slug).toBe("news-2")
    await updatePostTag(s.ctx, {
      publicId: tag.publicId,
      version: 0,
      translations: [{ lang: "en", name: "News", slug: "updates" }],
    })
    expect(count(s.db, "slug_history", "entity_type = 'post_tag' AND slug = 'news'")).toBe(1)
    expect(
      await resolvePostTagSlug({ platform: s.p, channel: s.channelA, lang: "en" }, "news"),
    ).toEqual({ slug: "updates" })
  })

  it("stores a channel cover and rejects a foreign or non-image media", async () => {
    const s = await blogHarness(getDb())
    const seedMedia = (publicId: string, bucket: string, mime: string, channelId: number) => {
      s.db
        .prepare(
          `INSERT INTO media
             (public_id, status, bucket, key, mime, width, height, sizes, created_at, updated_at)
           VALUES (?, 'ready', ?, ?, ?, 800, 600, '[320]', ?, ?)`,
        )
        .run(publicId, bucket, `public/media/${publicId}.png`, mime, NOW, NOW)
      const id = Number(
        s.db.prepare("SELECT id FROM media WHERE public_id = ?").pluck().get(publicId),
      )
      s.db
        .prepare("INSERT INTO media_channels (media_id, channel_id, created_at) VALUES (?, ?, ?)")
        .run(id, channelId, NOW)
    }
    seedMedia("med_cover", "public", "image/png", s.channelA.id)
    seedMedia("med_doc", "public", "application/pdf", s.channelA.id)
    seedMedia("med_foreign", "public", "image/png", s.channelB.id)

    const created = await createPost(s.ctx, {
      status: "published",
      coverMediaId: "med_cover",
      translations: [{ lang: "en", title: "Covered" }],
    })
    const detail = await getPost(s.ctx, created.publicId)
    expect(detail?.coverMediaId).toBe("med_cover")
    expect(detail?.cover?.url).toBe(`https://media.test/public/media/med_cover.png`)

    const shop = { platform: s.p, channel: s.channelA, lang: "en" }
    expect((await getShopPost(shop, "covered"))?.cover).toEqual({
      url: "https://media.test/public/media/med_cover.png",
      alt: "Covered",
    })
    expect((await listShopPosts(shop)).items[0]?.cover?.alt).toBe("Covered")

    await expect(
      createPost(s.ctx, {
        coverMediaId: "med_foreign",
        translations: [{ lang: "en", title: "Foreign" }],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(
      createPost(s.ctx, {
        coverMediaId: "med_doc",
        translations: [{ lang: "en", title: "Doc" }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    await updatePost(s.ctx, {
      publicId: created.publicId,
      version: 0,
      patch: { coverMediaId: null },
    })
    expect((await getPost(s.ctx, created.publicId))?.cover).toBeNull()
  })

  it("serves only published, dated posts in the current channel and filters by tag", async () => {
    const s = await blogHarness(getDb())
    const shop = { platform: s.p, channel: s.channelA, lang: "en" }

    const live = await createPost(s.ctx, {
      status: "published",
      translations: [{ lang: "en", title: "Live Post", slug: "live-post" }],
    })
    await createPost(s.ctx, {
      translations: [{ lang: "en", title: "Draft Post", slug: "draft-post" }],
    })
    await createPost(s.ctx, {
      status: "published",
      publishedAt: NOW + 1_000_000,
      translations: [{ lang: "en", title: "Scheduled", slug: "scheduled" }],
    })

    expect(await getShopPost(shop, "draft-post")).toBeNull()
    expect(await getShopPost(shop, "scheduled", NOW)).toBeNull()
    expect((await getShopPost(shop, "live-post"))?.title).toBe("Live Post")
    // Another channel never sees it.
    expect(
      await getShopPost({ ...shop, channel: { ...s.channelA, id: 999 } }, "live-post"),
    ).toBeNull()

    const tag = await createPostTag(s.ctx, {
      translations: [{ lang: "en", name: "Featured", slug: "featured" }],
    })
    await setPostTags(s.ctx, { publicId: live.publicId, tagIds: [tag.publicId] })
    const filtered = await listShopPosts(shop, { tag: "featured" })
    expect(filtered.items.map((item) => item.slug)).toEqual(["live-post"])
    expect((await getShopPostTag(shop, "featured"))?.name).toBe("Featured")

    await setPostChannels(s.ctx, { publicId: live.publicId, channelIds: [] })
    expect(await getShopPost(shop, "live-post")).toBeNull()
  })
})

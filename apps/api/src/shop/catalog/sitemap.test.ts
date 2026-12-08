import {
  createPage,
  createPost,
  createProduct,
  reindexProduct,
  setPageChannels,
  sitemap,
} from "@openmers/core"
import { describe, expect, it } from "vitest"
import { harness } from "./catalogHarness"

const NOW = 1_700_000_000_000

type Harness = Awaited<ReturnType<typeof harness>>

function adminCtx(h: Harness, permissions: string[]) {
  return {
    platform: h.platform,
    channel: h.channel,
    actor: { type: "admin" as const, id: 1, permissions: new Set(permissions) },
    now: NOW,
    requestId: "req_sitemap",
    lang: "en",
  }
}

describe("shop catalog sitemap", () => {
  it("pages products with visible-only rows, cursor and language alternates", async () => {
    const h = await harness()
    const second = await createProduct(adminCtx(h, ["products:write"]), {
      status: "active",
      translations: [
        { lang: "en", name: "Second", slug: "second" },
        { lang: "tr", name: "Ikinci", slug: "ikinci" },
      ],
      variants: [{ sku: "SECOND-1", taxCategoryCode: "std" }],
    })
    await reindexProduct(h.platform, second.publicId)

    const first = await h.call("sitemap", { type: "products", lang: "en", limit: 1 })
    expect(first.status).toBe(200)
    expect(first.json.items).toHaveLength(1)
    expect(first.json.nextCursor).toEqual(expect.any(String))
    expect(first.json.items[0].alternates).toHaveLength(2)

    const rest = await h.call("sitemap", {
      type: "products",
      lang: "en",
      limit: 1,
      cursor: first.json.nextCursor,
    })
    expect(rest.status).toBe(200)
    expect(rest.json.items).toHaveLength(1)
    expect(rest.json.nextCursor).toBeNull()

    const slugs = [first.json.items[0].slug, rest.json.items[0].slug].sort()
    expect(slugs).toEqual(["desk-lamp", "second"])

    // Archived products leave the read model (and the sitemap).
    await h.setStatus("archived", 0)
    const afterArchive = await h.call("sitemap", { type: "products", lang: "en" })
    expect(afterArchive.json.items.map((item: { slug: string }) => item.slug)).toEqual(["second"])
  })

  it("serves published pages/posts only and hides drafts", async () => {
    const h = await harness()
    await createPage(adminCtx(h, ["pages:write"]), {
      status: "published",
      translations: [{ lang: "en", title: "About", slug: "about" }],
    })
    await createPage(adminCtx(h, ["pages:write"]), {
      translations: [{ lang: "en", title: "Draft", slug: "draft" }],
    })
    const pages = await h.call("sitemap", { type: "pages", lang: "en" })
    expect(pages.json.items.map((item: { slug: string }) => item.slug)).toEqual(["about"])

    await createPost(adminCtx(h, ["pages:write"]), {
      status: "published",
      translations: [{ lang: "en", title: "Live", slug: "live" }],
    })
    await createPost(adminCtx(h, ["pages:write"]), {
      status: "published",
      publishedAt: NOW + 86_400_000,
      translations: [{ lang: "en", title: "Future", slug: "future" }],
    })
    const posts = await h.call("sitemap", { type: "posts", lang: "en" })
    expect(posts.json.items.map((item: { slug: string }) => item.slug)).toEqual(["live"])
  })

  it("never lists records of another channel or an unserved language", async () => {
    const h = await harness()
    const ctx = { platform: h.platform, channel: { ...h.channel, id: 999 }, lang: "en" }
    for (const type of ["products", "collections", "pages", "posts"] as const) {
      expect(await sitemap(ctx, { type, lang: "en" })).toEqual({ items: [], nextCursor: null })
    }
    await expect(
      sitemap(
        { platform: h.platform, channel: h.channel, lang: "en" },
        {
          type: "products",
          lang: "de",
        },
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("hides a page removed from the channel", async () => {
    const h = await harness()
    const page = await createPage(adminCtx(h, ["pages:write"]), {
      status: "published",
      translations: [{ lang: "en", title: "Contact", slug: "contact" }],
    })
    await setPageChannels(adminCtx(h, ["pages:write"]), { publicId: page.publicId, channelIds: [] })
    const result = await h.call("sitemap", { type: "pages", lang: "en" })
    expect(result.json.items).toEqual([])
  })
})

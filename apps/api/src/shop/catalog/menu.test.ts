import {
  createCollection,
  createPage,
  createPost,
  insertChannel,
  loadChannels,
  setMenu,
} from "@openmers/core"
import { describe, expect, it } from "vitest"
import { harness } from "./catalogHarness"

const NOW = 1_700_000_000_000

type Harness = Awaited<ReturnType<typeof harness>>

function adminCtx(h: Harness) {
  return {
    platform: h.platform,
    channel: h.channel,
    actor: {
      type: "admin" as const,
      id: 1,
      permissions: new Set<string>(["pages:write", "products:write", "blog:write"]),
    },
    now: NOW,
    requestId: "req_menu",
    lang: "en",
  }
}

describe("shop catalog menu", () => {
  it("resolves a storefront href per target type and keeps nesting", async () => {
    const h = await harness()
    const ctx = adminCtx(h)
    const collection = await createCollection(ctx, {
      translations: [{ lang: "en", name: "Summer Sale", slug: "summer-sale" }],
    })
    const page = await createPage(ctx, {
      status: "published",
      translations: [{ lang: "en", title: "About", slug: "about" }],
    })
    const post = await createPost(ctx, {
      status: "published",
      translations: [{ lang: "en", title: "Hello", slug: "hello" }],
    })
    const menu = await setMenu(ctx, {
      handle: "header",
      title: "Header",
      items: [
        { label: "Contact", targetType: "url", target: "/contact" },
        {
          label: "Shop",
          targetType: "collection",
          target: collection.publicId,
          children: [{ label: "Lamp", targetType: "product", target: h.product }],
        },
        { label: "About", targetType: "page", target: page.publicId },
        { label: "Blog", targetType: "post", target: post.publicId },
      ],
    })

    const res = await h.call("menu", { handle: "header" })
    expect(res.status).toBe(200)
    expect(res.json).toEqual({
      handle: "header",
      items: [
        { label: "Contact", href: "/contact", children: [] },
        {
          label: "Shop",
          href: "/collections/summer-sale",
          children: [{ label: "Lamp", href: "/products/desk-lamp", children: [] }],
        },
        { label: "About", href: "/pages/about", children: [] },
        { label: "Blog", href: "/blog/hello", children: [] },
      ],
    })

    const cached = await h.get("menu?handle=header")
    expect(cached.headers.get("cache-tag")).toContain(`menu:${menu.publicId}`)
  })

  it("uses the requested language and falls back to the channel default", async () => {
    const h = await harness()
    const ctx = adminCtx(h)
    const collection = await createCollection(ctx, {
      translations: [
        { lang: "en", name: "Summer Sale", slug: "summer-sale" },
        { lang: "tr", name: "Yaz Indirimi", slug: "yaz-indirimi" },
      ],
    })
    const enOnly = await createPage(ctx, {
      status: "published",
      translations: [{ lang: "en", title: "About", slug: "about" }],
    })
    await setMenu(ctx, {
      handle: "header",
      title: "Header",
      items: [
        { label: "Shop", targetType: "collection", target: collection.publicId },
        { label: "Lamp", targetType: "product", target: h.product },
        { label: "About", targetType: "page", target: enOnly.publicId },
      ],
    })

    const tr = await h.call("menu", { handle: "header", lang: "tr" })
    expect(tr.status).toBe(200)
    expect(tr.json.items).toEqual([
      { label: "Shop", href: "/tr/koleksiyonlar/yaz-indirimi", children: [] },
      { label: "Lamp", href: "/tr/urunler/masa-lambasi", children: [] },
      // No Turkish page translation: the default-language slug and prefix-less path are used.
      { label: "About", href: "/pages/about", children: [] },
    ])
  })

  it("drops a broken, unpublished or deleted target with its children", async () => {
    const h = await harness()
    const ctx = adminCtx(h)
    const draft = await createPage(ctx, {
      translations: [{ lang: "en", title: "Draft", slug: "draft" }],
    })
    await setMenu(ctx, {
      handle: "header",
      title: "Header",
      items: [
        { label: "Home", targetType: "url", target: "/" },
        {
          label: "Missing",
          targetType: "collection",
          target: "col_missing",
          children: [{ label: "Orphan", targetType: "url", target: "/orphan" }],
        },
        { label: "Draft", targetType: "page", target: draft.publicId },
      ],
    })

    const res = await h.call("menu", { handle: "header" })
    expect(res.status).toBe(200)
    expect(res.json).toEqual({
      handle: "header",
      items: [{ label: "Home", href: "/", children: [] }],
    })
  })

  it("never serves another channel's menu", async () => {
    const h = await harness()
    const otherId = await insertChannel(
      h.platform,
      {
        code: "other",
        defaultCurrency: "USD",
        currencies: ["USD"],
        defaultLang: "en",
        langs: ["en"],
      },
      NOW,
    )
    const other = (await loadChannels(h.platform)).find((channel) => channel.publicId === otherId)
    if (!other) throw new Error("other channel missing")
    await setMenu(
      { ...adminCtx(h), channel: other },
      {
        handle: "header",
        title: "Header",
        items: [{ label: "Home", targetType: "url", target: "/" }],
      },
    )

    const res = await h.call("menu", { handle: "header" })
    expect(res.status).toBe(200)
    expect(res.json).toEqual({ handle: "header", items: [] })
  })

  it("returns an empty menu for an unknown handle", async () => {
    const h = await harness()
    const res = await h.call("menu", { handle: "missing" })
    expect(res.status).toBe(200)
    expect(res.json).toEqual({ handle: "missing", items: [] })
  })
})

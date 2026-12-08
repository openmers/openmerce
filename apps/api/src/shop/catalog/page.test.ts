import {
  createPage,
  getShopPage,
  resolvePageSlug,
  setPageChannels,
  updatePage,
} from "@openmers/core"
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
    requestId: "req_page",
    lang: "en",
  }
}

describe("shop catalog page", () => {
  it("serves a published page per language with default-language fallback", async () => {
    const h = await harness()
    const created = await createPage(adminCtx(h), {
      status: "published",
      translations: [
        { lang: "en", title: "About", slug: "about", bodyMd: "# About" },
        { lang: "tr", title: "Hakkinda", slug: "hakkinda", bodyMd: "# Hakkinda" },
      ],
    })

    const en = await h.call("page", { slug: "about" })
    expect(en.status).toBe(200)
    expect(en.json).toMatchObject({
      publicId: created.publicId,
      title: "About",
      bodyMd: "# About",
      slug: "about",
    })
    expect(en.json.alternates).toEqual([
      { lang: "en", slug: "about" },
      { lang: "tr", slug: "hakkinda" },
    ])

    const tr = await h.get("page?slug=hakkinda", { "x-openmers-lang": "tr" })
    expect(tr.status).toBe(200)
    expect(((await tr.json()) as { title: string }).title).toBe("Hakkinda")

    expect((await h.call("page", { slug: "nope" })).status).toBe(404)
  })

  it("never serves a draft page and hides a page on another channel", async () => {
    const h = await harness()
    await createPage(adminCtx(h), {
      translations: [{ lang: "en", title: "Draft", slug: "draft" }],
    })
    expect((await h.call("page", { slug: "draft" })).status).toBe(404)

    const published = await createPage(adminCtx(h), {
      status: "published",
      translations: [{ lang: "en", title: "Live", slug: "live" }],
    })
    const other = await getShopPage(
      { platform: h.platform, channel: { ...h.channel, id: 999 }, lang: "en" },
      "live",
    )
    expect(other).toBeNull()

    await setPageChannels(adminCtx(h), { publicId: published.publicId, channelIds: [] })
    expect((await h.call("page", { slug: "live" })).status).toBe(404)

    // Publishing the draft makes it visible.
    const draft = await createPage(adminCtx(h), {
      status: "published",
      translations: [{ lang: "en", title: "Later", slug: "later" }],
    })
    expect(draft.version).toBe(0)
    expect((await h.call("page", { slug: "later" })).status).toBe(200)
  })

  it("resolves a renamed page slug through slug history", async () => {
    const h = await harness()
    const created = await createPage(adminCtx(h), {
      status: "published",
      translations: [{ lang: "en", title: "Help", slug: "help" }],
    })
    await updatePage(adminCtx(h), {
      publicId: created.publicId,
      version: 0,
      translations: [{ lang: "en", title: "Help", slug: "support" }],
      patch: {},
    })

    expect(
      await resolvePageSlug({ platform: h.platform, channel: h.channel, lang: "en" }, "help"),
    ).toEqual({ slug: "support" })
    const resolved = await h.call("resolveSlug", { slug: "help", kind: "page" })
    expect(resolved.status).toBe(200)
    expect(resolved.json).toEqual({ slug: "support" })
    // A product lookup must not see a page history row.
    expect((await h.call("resolveSlug", { slug: "help" })).status).toBe(404)
  })
})

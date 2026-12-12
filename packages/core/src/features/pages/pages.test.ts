import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { getShopPage, resolvePageSlug } from "../catalogIndex"
import { count, pageHarness } from "./__testing__/harness"
import { createPage } from "./createPage"
import { getPage } from "./getPage"
import { listPages } from "./listPages"
import { setPageChannels } from "./setPageChannels"
import { updatePage } from "./updatePage"

describeOnTargets("page admin", (getDb) => {
  it("generates, dedupes and stores slugs with history on change", async () => {
    const s = await pageHarness(getDb())
    const first = await createPage(s.ctx, {
      translations: [{ lang: "en", title: "About Us" }],
    })
    const second = await createPage(s.ctx, {
      translations: [{ lang: "en", title: "About Us" }],
    })
    expect((await getPage(s.ctx, first.publicId))?.translations[0]?.slug).toBe("about-us")
    expect((await getPage(s.ctx, second.publicId))?.translations[0]?.slug).toBe("about-us-2")

    const normalized = await createPage(s.ctx, {
      translations: [{ lang: "en", title: "Legal", slug: "  Legal/Terms  " }],
    })
    expect((await getPage(s.ctx, normalized.publicId))?.translations[0]?.slug).toBe("legal-terms")

    const updated = await updatePage(s.ctx, {
      publicId: first.publicId,
      version: 0,
      translations: [{ lang: "en", title: "About Us", slug: "about-deals" }],
      patch: {},
    })
    expect(updated.version).toBe(1)
    expect((await getPage(s.ctx, first.publicId))?.translations[0]?.slug).toBe("about-deals")
    expect(count(s.db, "slug_history", "entity_type = 'page' AND slug = 'about-us'")).toBe(1)

    // An unchanged stored slug is kept verbatim on a later save without a slug.
    await updatePage(s.ctx, {
      publicId: first.publicId,
      version: 1,
      translations: [{ lang: "en", title: "About Us" }],
      patch: {},
    })
    expect((await getPage(s.ctx, first.publicId))?.translations[0]?.slug).toBe("about-deals")
  })

  it("serves only published pages linked to the current channel", async () => {
    const s = await pageHarness(getDb())
    const draft = await createPage(s.ctx, {
      translations: [{ lang: "en", title: "Draft Page", slug: "draft-page" }],
    })
    const published = await createPage(s.ctx, {
      status: "published",
      translations: [{ lang: "en", title: "Live Page", slug: "live-page" }],
    })

    expect(
      await getShopPage({ platform: s.p, channel: s.channelA, lang: "en" }, "draft-page"),
    ).toBeNull()
    expect(
      (await getShopPage({ platform: s.p, channel: s.channelA, lang: "en" }, "live-page"))?.title,
    ).toBe("Live Page")

    // Another channel never sees it.
    expect(
      await getShopPage(
        { platform: s.p, channel: { ...s.channelA, id: 999 }, lang: "en" },
        "live-page",
      ),
    ).toBeNull()

    // Publishing the draft makes it visible; unlinking hides the page everywhere.
    await updatePage(s.ctx, {
      publicId: draft.publicId,
      version: 0,
      patch: { status: "published" },
    })
    expect(
      await getShopPage({ platform: s.p, channel: s.channelA, lang: "en" }, "draft-page"),
    ).not.toBeNull()

    await setPageChannels(s.ctx, { publicId: published.publicId, channelIds: [] })
    expect(
      await getShopPage({ platform: s.p, channel: s.channelA, lang: "en" }, "live-page"),
    ).toBeNull()
  })

  it("resolves a renamed page slug and purges the page cache tag", async () => {
    const s = await pageHarness(getDb())
    const created = await createPage(s.ctx, {
      status: "published",
      translations: [{ lang: "en", title: "Help", slug: "help" }],
    })

    const purged: string[][] = []
    s.p.purge = async (tags: readonly string[]) => {
      purged.push([...tags])
    }
    await updatePage(s.ctx, {
      publicId: created.publicId,
      version: 0,
      translations: [{ lang: "en", title: "Help", slug: "support" }],
      patch: {},
    })
    expect(purged.some((tags) => tags.includes("pages"))).toBe(true)

    expect(
      await resolvePageSlug({ platform: s.p, channel: s.channelA, lang: "en" }, "help"),
    ).toEqual({ slug: "support" })
  })

  it("filters the admin list by any-language title and status", async () => {
    const s = await pageHarness(getDb())
    await createPage(s.ctx, {
      translations: [
        { lang: "en", title: "Shipping 100%", slug: "shipping" },
        { lang: "tr", title: "Kargo", slug: "kargo" },
      ],
    })
    await createPage(s.ctx, {
      status: "published",
      translations: [{ lang: "en", title: "About", slug: "about" }],
    })
    const titles = async (input: Parameters<typeof listPages>[1]) =>
      (await listPages(s.ctx, input)).items.map((i) => i.title).sort()
    expect(await titles({ q: "kar" })).toEqual(["Shipping 100%"])
    expect(await titles({ q: "0%" })).toEqual(["Shipping 100%"])
    expect(await titles({ q: "_" })).toEqual([])
    expect(await titles({ status: "published" })).toEqual(["About"])
    expect(await titles({ status: "draft", q: "about" })).toEqual([])
  })
})

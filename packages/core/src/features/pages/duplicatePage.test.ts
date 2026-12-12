import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, pageHarness } from "./__testing__/harness"
import { createPage } from "./createPage"
import { duplicatePage } from "./duplicatePage"
import { getPage } from "./getPage"
import { listPages } from "./listPages"

describeOnTargets("page duplicate", (getDb) => {
  it("copies translations as a draft without channels, with free slugs", async () => {
    const s = await pageHarness(getDb())
    const source = await createPage(s.ctx, {
      status: "published",
      robots: "noindex",
      translations: [
        { lang: "en", title: "About", bodyMd: "Hi", seoTitle: "About us" },
        { lang: "de", title: "Über uns" },
      ],
    })

    const first = await duplicatePage(s.ctx, { publicId: source.publicId })
    expect(first).toMatchObject({ publicId: expect.stringMatching(/^pg_/), version: 0 })
    const copy = await getPage(s.ctx, first.publicId)
    expect(copy).toMatchObject({ status: "draft", robots: "noindex", channelIds: [] })
    expect(copy?.translations.map((t) => [t.lang, t.title, t.slug, t.bodyMd, t.seoTitle])).toEqual(
      expect.arrayContaining([
        ["en", "About (copy)", "about-copy", "Hi", "About us"],
        ["de", "Über uns (copy)", "ueber-uns-copy", "", null],
      ]),
    )

    const second = await duplicatePage(s.ctx, { publicId: source.publicId })
    const secondCopy = await getPage(s.ctx, second.publicId)
    expect(secondCopy?.translations.find((t) => t.lang === "en")?.slug).toBe("about-copy-2")
    const listed = (await listPages(s.ctx, { limit: 50 })).items.map((i) => i.publicId)
    expect(listed).toEqual(expect.arrayContaining([first.publicId, second.publicId]))
    expect(
      count(
        s.db,
        "audit_log",
        `entity_public_id = '${first.publicId}' AND after LIKE '%duplicatedFrom%'`,
      ),
    ).toBe(1)
  })

  it("rejects an unknown page", async () => {
    const s = await pageHarness(getDb())
    await expect(duplicatePage(s.ctx, { publicId: "pg_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})

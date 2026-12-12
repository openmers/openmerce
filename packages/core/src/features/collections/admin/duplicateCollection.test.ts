import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { collectionHarness, count, seedProduct } from "./__testing__/harness"
import { createCollection } from "./createCollection"
import { duplicateCollection } from "./duplicateCollection"
import { getCollection } from "./getCollection"
import { listCollections } from "./listCollections"
import { setCollectionProducts } from "./membership"

describeOnTargets("collection duplicate", (getDb) => {
  it("copies translations, parent and members hidden, with free slugs", async () => {
    const s = await collectionHarness(getDb())
    seedProduct(s.db, "prd_one")
    const root = await createCollection(s.ctx, { translations: [{ lang: "en", name: "Root" }] })
    const source = await createCollection(s.ctx, {
      parentId: root.publicId,
      inheritFilters: false,
      robots: "noindex",
      translations: [
        { lang: "en", name: "Summer", description: "Hot" },
        { lang: "de", name: "Sommer" },
      ],
    })
    await setCollectionProducts(s.ctx, { publicId: source.publicId, productPublicIds: ["prd_one"] })

    const first = await duplicateCollection(s.ctx, { publicId: source.publicId })
    expect(first).toMatchObject({ publicId: expect.stringMatching(/^col_/), version: 0 })
    const copy = await getCollection(s.ctx, first.publicId)
    expect(copy).toMatchObject({
      parentId: root.publicId,
      position: 1,
      inheritFilters: false,
      robots: "noindex",
      channelIds: [],
      productPublicIds: ["prd_one"],
    })
    expect(copy?.translations.map((t) => [t.lang, t.name, t.slug, t.description])).toEqual(
      expect.arrayContaining([
        ["en", "Summer (copy)", "summer-copy", "Hot"],
        ["de", "Sommer (copy)", "sommer-copy", null],
      ]),
    )

    // A second copy gets the next free slug; a copy without channels is still listed for admins.
    const second = await duplicateCollection(s.ctx, { publicId: source.publicId })
    const secondCopy = await getCollection(s.ctx, second.publicId)
    expect(secondCopy?.translations.find((t) => t.lang === "en")?.slug).toBe("summer-copy-2")
    const listed = (await listCollections(s.ctx, { limit: 50 })).items.map((i) => i.publicId)
    expect(listed).toEqual(expect.arrayContaining([first.publicId, second.publicId]))

    expect(
      count(
        s.db,
        "audit_log",
        `entity_public_id = '${first.publicId}' AND after LIKE '%duplicatedFrom%'`,
      ),
    ).toBe(1)
    expect(count(s.db, "outbox", "kind = 'reindex'")).toBeGreaterThan(0)
  })

  it("rejects an unknown collection", async () => {
    const s = await collectionHarness(getDb())
    await expect(duplicateCollection(s.ctx, { publicId: "col_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})

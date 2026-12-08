import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { collectionHarness, collectionId, count, seedProduct } from "./__testing__/harness"
import { createCollection } from "./createCollection"
import { deleteCollection } from "./deleteCollection"
import { getCollection } from "./getCollection"
import { listCollections } from "./listCollections"
import {
  addCollectionProducts,
  removeCollectionProducts,
  setCollectionProducts,
} from "./membership"
import { moveCollection } from "./moveCollection"
import { setCollectionChannels } from "./setCollectionChannels"
import { updateCollection } from "./updateCollection"

async function createRoot(
  s: Awaited<ReturnType<typeof collectionHarness>>,
  name = "Summer",
  parentId: string | null = null,
) {
  return createCollection(s.ctx, { parentId, translations: [{ lang: "en", name }] })
}

describeOnTargets("collection admin", (getDb) => {
  it("generates, dedupes and stores slugs with history on change", async () => {
    const s = await collectionHarness(getDb())
    const first = await createCollection(s.ctx, {
      translations: [{ lang: "en", name: "Summer Sale" }],
    })
    const second = await createCollection(s.ctx, {
      translations: [{ lang: "en", name: "Summer Sale" }],
    })
    expect((await getCollection(s.ctx, first.publicId))?.translations[0]?.slug).toBe("summer-sale")
    expect((await getCollection(s.ctx, second.publicId))?.translations[0]?.slug).toBe(
      "summer-sale-2",
    )

    await createCollection(s.ctx, {
      translations: [{ lang: "en", name: "Winter", slug: "  Winter/Wear  " }],
    })
    const winter = (await listCollections(s.ctx, { limit: 10 })).items.find(
      (item) => item.name === "Winter",
    )
    expect(winter?.slug).toBe("winter-wear")

    const updated = await updateCollection(s.ctx, {
      publicId: first.publicId,
      version: 0,
      translations: [{ lang: "en", name: "Summer Sale", slug: "summer-deals" }],
      patch: {},
    })
    expect(updated.version).toBe(1)
    expect((await getCollection(s.ctx, first.publicId))?.translations[0]?.slug).toBe("summer-deals")
    expect(count(s.db, "slug_history", "entity_type = 'collection' AND slug = 'summer-sale'")).toBe(
      1,
    )

    // An unchanged stored slug is kept verbatim on a later save without a slug.
    await updateCollection(s.ctx, {
      publicId: first.publicId,
      version: 1,
      translations: [{ lang: "en", name: "Summer Sale" }],
      patch: {},
    })
    expect((await getCollection(s.ctx, first.publicId))?.translations[0]?.slug).toBe("summer-deals")
  })

  it("rejects cycles and nesting deeper than three levels", async () => {
    const s = await collectionHarness(getDb())
    const root = await createRoot(s, "Root")
    const child = await createCollection(s.ctx, {
      parentId: root.publicId,
      translations: [{ lang: "en", name: "Child" }],
    })
    const grandchild = await createCollection(s.ctx, {
      parentId: child.publicId,
      translations: [{ lang: "en", name: "Grandchild" }],
    })
    await expect(
      createCollection(s.ctx, {
        parentId: grandchild.publicId,
        translations: [{ lang: "en", name: "Too deep" }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    const other = await createRoot(s, "Other")
    await expect(
      moveCollection(s.ctx, {
        publicId: other.publicId,
        parentId: grandchild.publicId,
        position: 0,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      moveCollection(s.ctx, {
        publicId: root.publicId,
        parentId: grandchild.publicId,
        position: 0,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      moveCollection(s.ctx, { publicId: root.publicId, parentId: root.publicId, position: 0 }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    // A legal move keeps the tree within the cap and returns the new parent.
    await moveCollection(s.ctx, {
      publicId: grandchild.publicId,
      parentId: other.publicId,
      position: 1,
    })
    expect((await getCollection(s.ctx, grandchild.publicId))?.parentId).toBe(other.publicId)
  })

  it("soft deletes and refuses while children exist", async () => {
    const s = await collectionHarness(getDb())
    const root = await createRoot(s, "Root")
    const child = await createCollection(s.ctx, {
      parentId: root.publicId,
      translations: [{ lang: "en", name: "Child" }],
    })
    await expect(
      deleteCollection(s.ctx, { publicId: root.publicId, version: 0 }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    await deleteCollection(s.ctx, { publicId: child.publicId, version: 0 })
    await deleteCollection(s.ctx, { publicId: root.publicId, version: 0 })
    expect(await getCollection(s.ctx, root.publicId)).toBeNull()
    expect(count(s.db, "collections", "deleted_at IS NOT NULL")).toBe(2)
  })

  it("writes manual membership for every variant and reindexes affected products", async () => {
    const s = await collectionHarness(getDb())
    const created = await createRoot(s, "Featured")
    seedProduct(s.db, "prod_one")
    seedProduct(s.db, "prod_other", "chn_second")

    await setCollectionProducts(s.ctx, {
      publicId: created.publicId,
      productPublicIds: ["prod_one"],
    })
    expect(count(s.db, "collection_variants")).toBe(2)
    expect(
      count(s.db, "outbox", "event = 'product.changed' AND dedupe_key = 'product:prod_one'"),
    ).toBe(1)
    expect((await getCollection(s.ctx, created.publicId))?.productPublicIds).toEqual(["prod_one"])

    await addCollectionProducts(s.ctx, {
      publicId: created.publicId,
      productPublicIds: ["prod_one"],
    })
    expect(count(s.db, "collection_variants")).toBe(2)

    await removeCollectionProducts(s.ctx, {
      publicId: created.publicId,
      productPublicIds: ["prod_one"],
    })
    expect(count(s.db, "collection_variants")).toBe(0)

    await expect(
      addCollectionProducts(s.ctx, {
        publicId: created.publicId,
        productPublicIds: ["prod_other"],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(count(s.db, "collection_variants")).toBe(0)
  })

  it("lists the caller channel and unassigned collections, not other channels'", async () => {
    const s = await collectionHarness(getDb())
    await createRoot(s, "Alpha")
    const beta = await createRoot(s, "Beta")
    const gamma = await createRoot(s, "Gamma")
    await setCollectionChannels(s.ctx, {
      publicId: beta.publicId,
      channelIds: [s.channelB.publicId],
    })
    await setCollectionChannels(s.ctx, { publicId: gamma.publicId, channelIds: [] })

    const listedA = await listCollections(s.ctx, { limit: 10 })
    expect(listedA.items.map((item) => item.name).sort()).toEqual(["Alpha", "Gamma"])
    const listedB = await listCollections({ ...s.ctx, channel: s.channelB }, { limit: 10 })
    expect(listedB.items.map((item) => item.name).sort()).toEqual(["Beta", "Gamma"])

    const roots = await listCollections(s.ctx, { limit: 10, parentId: null })
    expect(roots.items.some((item) => item.name === "Alpha")).toBe(true)
    await expect(listCollections(s.ctx, { cursor: "bad" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })

  it("creates a record on the caller and default channel and counts products", async () => {
    const s = await collectionHarness(getDb())
    const created = await createCollection(
      { ...s.ctx, channel: s.channelB },
      { translations: [{ lang: "en", name: "Both" }] },
    )
    const detail = await getCollection(s.ctx, created.publicId)
    expect(detail?.channelIds.sort()).toEqual(["chn_main", "chn_second"])
    seedProduct(s.db, "prod_count")
    await setCollectionProducts(s.ctx, {
      publicId: created.publicId,
      productPublicIds: ["prod_count"],
    })
    const item = (await listCollections(s.ctx, { limit: 10 })).items.find(
      (entry) => entry.publicId === created.publicId,
    )
    expect(item?.productCount).toBe(1)
    expect(collectionId(s.db, created.publicId)).toBeGreaterThan(0)
  })
})

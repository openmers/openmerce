import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { collectionHarness, count, seedProduct } from "./__testing__/harness"
import { createCollection } from "./createCollection"
import { getCollection } from "./getCollection"
import { listCollections } from "./listCollections"
import { setCollectionProducts } from "./membership"

describeOnTargets("collection filter inheritance", (getDb) => {
  it("treats an inheriting child as the intersection of its own and parent membership", async () => {
    const s = await collectionHarness(getDb())
    const parent = await createCollection(s.ctx, {
      translations: [{ lang: "en", name: "Parent" }],
    })
    const child = await createCollection(s.ctx, {
      parentId: parent.publicId,
      translations: [{ lang: "en", name: "Child" }],
    })
    seedProduct(s.db, "prod_keep")
    seedProduct(s.db, "prod_only")

    await setCollectionProducts(s.ctx, {
      publicId: parent.publicId,
      productPublicIds: ["prod_keep"],
    })
    await setCollectionProducts(s.ctx, {
      publicId: child.publicId,
      productPublicIds: ["prod_keep", "prod_only"],
    })

    const detail = await getCollection(s.ctx, child.publicId)
    expect(detail?.productPublicIds).toEqual(["prod_keep"])
    expect(detail?.inheritedFilters).toEqual([
      { publicId: parent.publicId, name: "Parent", filters: [] },
    ])
    const listed = (await listCollections(s.ctx, { limit: 10 })).items.find(
      (item) => item.publicId === child.publicId,
    )
    expect(listed?.productCount).toBe(1)
  })

  it("reindexes the inheriting branch when a parent's membership changes", async () => {
    const s = await collectionHarness(getDb())
    const parent = await createCollection(s.ctx, {
      translations: [{ lang: "en", name: "Parent" }],
    })
    const child = await createCollection(s.ctx, {
      parentId: parent.publicId,
      translations: [{ lang: "en", name: "Child" }],
    })
    seedProduct(s.db, "prod_parent")
    seedProduct(s.db, "prod_child")

    await setCollectionProducts(s.ctx, {
      publicId: parent.publicId,
      productPublicIds: ["prod_parent"],
    })
    await setCollectionProducts(s.ctx, {
      publicId: child.publicId,
      productPublicIds: ["prod_child", "prod_parent"],
    })
    s.db.prepare("DELETE FROM outbox WHERE dedupe_key = ?").run("product:prod_child")

    await setCollectionProducts(s.ctx, { publicId: parent.publicId, productPublicIds: [] })

    expect(count(s.db, "outbox", "dedupe_key = 'product:prod_child'")).toBe(1)
    expect((await getCollection(s.ctx, child.publicId))?.productPublicIds).toEqual([])
  })
})

import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { collectionHarness } from "./__testing__/harness"
import { createCollection } from "./createCollection"
import { listCollections } from "./listCollections"

describeOnTargets("collection list search", (getDb) => {
  it("matches name or slug at every level and treats % and _ literally", async () => {
    const s = await collectionHarness(getDb())
    const root = await createCollection(s.ctx, { translations: [{ lang: "en", name: "Shoes" }] })
    const child = await createCollection(s.ctx, {
      parentId: root.publicId,
      translations: [{ lang: "en", name: "Running shoes" }],
    })
    const sale = await createCollection(s.ctx, { translations: [{ lang: "en", name: "50% off" }] })

    const names = async (input: { q: string; parentId?: string | null }) =>
      (await listCollections(s.ctx, input)).items.map((i) => i.publicId).sort()
    expect(await names({ q: "shoes", parentId: null })).toEqual(
      [root.publicId, child.publicId].sort(),
    )
    expect(await names({ q: "running-sh" })).toEqual([child.publicId])
    expect(await names({ q: "50%" })).toEqual([sale.publicId])
    expect(await names({ q: "_" })).toEqual([])
  })
})

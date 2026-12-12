import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { facetHarness } from "./__testing__/harness"
import { createFacet } from "./createFacet"
import { listFacets } from "./listFacets"

describeOnTargets("facet list search", (getDb) => {
  it("matches the code or any-language name, with LIKE wildcards as literals", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: [{ lang: "tr", name: "Renk" }] })
    await createFacet(s.ctx, { code: "brand", translations: [{ lang: "en", name: "Brand" }] })
    const search = async (q: string) =>
      (await listFacets(s.ctx, { limit: 10, q })).items.map((i) => i.code).sort()
    expect(await search("BRA")).toEqual(["brand"])
    expect(await search("enk")).toEqual(["color"])
    expect(await search("%")).toEqual([])
    expect(await search("_")).toEqual([])
  })
})

import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, facetHarness, facetValueId, seedProductLink } from "./__testing__/harness"
import { createFacet } from "./createFacet"
import { createFacetValue } from "./createFacetValue"
import { deleteFacet } from "./deleteFacet"
import { deleteFacetValue } from "./deleteFacetValue"
import { getFacet } from "./getFacet"
import { listFacets } from "./listFacets"
import { setFacetChannels } from "./setFacetChannels"
import { setFacetValueChannels } from "./setFacetValueChannels"
import { updateFacet } from "./updateFacet"
import { updateFacetValue } from "./updateFacetValue"

const EN = [{ lang: "en", name: "Color" }]

describeOnTargets("facet admin", (getDb) => {
  it("creates a facet with translations, the caller's channel and audit", async () => {
    const s = await facetHarness(getDb())
    const created = await createFacet(s.ctx, { code: "color", translations: EN })
    expect(created.code).toBe("color")

    const detail = await getFacet(s.ctx, "color")
    expect(detail).toMatchObject({
      code: "color",
      private: false,
      translations: EN,
      channelIds: [s.channelA.publicId],
      values: [],
    })
    expect(count(s.db, "facet_translations")).toBe(1)
    expect(count(s.db, "facet_channels")).toBe(1)
    expect(count(s.db, "audit_log", "action = 'products:write'")).toBe(1)

    await expect(createFacet(s.ctx, { code: "color", translations: EN })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    await expect(createFacet(s.ctx, { code: " ", translations: EN })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
    await expect(createFacet(s.ctx, { code: "size", translations: [] })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })

  it("updates the code, private flag and translations", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    const updated = await updateFacet(s.ctx, {
      code: "color",
      patch: {
        code: "colour",
        private: true,
        translations: [
          { lang: "en", name: "Colour" },
          { lang: "tr", name: "Renk" },
        ],
      },
    })
    expect(updated).toEqual({ code: "colour" })
    const detail = await getFacet(s.ctx, "colour")
    expect(detail).toMatchObject({
      code: "colour",
      private: true,
      translations: [
        { lang: "en", name: "Colour" },
        { lang: "tr", name: "Renk" },
      ],
    })
    await expect(
      updateFacet(s.ctx, { code: "missing", patch: { private: true } }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("lists the request channel and unassigned facets, not other channels'", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await createFacet(s.ctx, { code: "size", translations: [{ lang: "en", name: "Size" }] })
    await createFacet(s.ctx, { code: "brand", translations: [{ lang: "en", name: "Brand" }] })

    await setFacetChannels(s.ctx, { code: "size", channelIds: [s.channelB.publicId] })
    await setFacetChannels(s.ctx, { code: "brand", channelIds: [] })

    const listedA = await listFacets(s.ctx, { limit: 10 })
    expect(listedA.items.map((i) => i.code).sort()).toEqual(["brand", "color"])
    const listedB = await listFacets({ platform: s.p, channel: s.channelB }, { limit: 10 })
    expect(listedB.items.map((i) => i.code).sort()).toEqual(["brand", "size"])

    const filtered = await listFacets(s.ctx, { limit: 10, private: false })
    expect(filtered.items.length).toBe(2)
    await expect(listFacets(s.ctx, { cursor: "bad" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })

  it("creates, updates and deletes a facet value with its translations", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await createFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })
    expect((await getFacet(s.ctx, "color"))?.values).toMatchObject([
      { code: "red", translations: [{ lang: "en", name: "Red" }], channelIds: ["chn_main"] },
    ])

    await updateFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      patch: { code: "crimson", translations: [{ lang: "en", name: "Crimson" }] },
    })
    expect((await getFacet(s.ctx, "color"))?.values).toMatchObject([
      { code: "crimson", translations: [{ lang: "en", name: "Crimson" }] },
    ])

    await setFacetValueChannels(s.ctx, {
      facetCode: "color",
      code: "crimson",
      channelIds: [s.channelB.publicId],
    })
    expect((await getFacet(s.ctx, "color"))?.values[0]?.channelIds).toEqual([s.channelB.publicId])
    await setFacetValueChannels(s.ctx, {
      facetCode: "color",
      code: "crimson",
      channelIds: [],
    })
    expect((await getFacet(s.ctx, "color"))?.values[0]?.channelIds).toEqual([])
    await expect(
      setFacetValueChannels(s.ctx, {
        facetCode: "color",
        code: "crimson",
        channelIds: ["chn_missing"],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    await deleteFacetValue(s.ctx, { facetCode: "color", code: "crimson" })
    expect((await getFacet(s.ctx, "color"))?.values).toEqual([])
    expect(count(s.db, "facet_value_translations")).toBe(0)
    expect(count(s.db, "facet_value_channels")).toBe(0)
  })

  it("refuses a value code duplicated within one facet only", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await createFacet(s.ctx, { code: "finish", translations: [{ lang: "en", name: "Finish" }] })
    await createFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })
    await expect(
      createFacetValue(s.ctx, {
        facetCode: "color",
        code: "red",
        translations: [{ lang: "en", name: "Red again" }],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    await createFacetValue(s.ctx, {
      facetCode: "finish",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })
    await expect(
      createFacetValue(s.ctx, {
        facetCode: "missing",
        code: "red",
        translations: [{ lang: "en", name: "Red" }],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("reindexes affected products when a facet value update changes the read model", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await createFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })
    seedProductLink(s.db, "prd_1", facetValueId(s.db, "color", "red"))

    await updateFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      patch: { code: "crimson" },
    })
    expect(count(s.db, "outbox", "event = 'product.changed'")).toBe(1)
    expect(count(s.db, "outbox", "dedupe_key = 'product:prd_1'")).toBe(1)
  })

  it("reindexes affected products when a facet channel set changes", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await createFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })
    seedProductLink(s.db, "prd_1", facetValueId(s.db, "color", "red"))

    await setFacetChannels(s.ctx, { code: "color", channelIds: [s.channelB.publicId] })
    expect(count(s.db, "outbox", "event = 'product.changed'")).toBe(1)
  })

  it("refuses deleting a value or facet still used by a product", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await createFacetValue(s.ctx, {
      facetCode: "color",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })
    seedProductLink(s.db, "prd_1", facetValueId(s.db, "color", "red"))

    await expect(
      deleteFacetValue(s.ctx, { facetCode: "color", code: "red" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    await expect(deleteFacet(s.ctx, { code: "color" })).rejects.toMatchObject({ code: "CONFLICT" })
    expect(await getFacet(s.ctx, "color")).not.toBeNull()
    expect(count(s.db, "facet_values")).toBe(1)

    s.db.prepare("DELETE FROM product_facet_values").run()
    await deleteFacet(s.ctx, { code: "color" })
    expect(await getFacet(s.ctx, "color")).toBeNull()
    for (const table of [
      "facet_values",
      "facet_translations",
      "facet_value_translations",
      "facet_channels",
      "facet_value_channels",
    ]) {
      expect(count(s.db, table)).toBe(0)
    }
  })

  it("reports NOT_FOUND for unknown delete targets", async () => {
    const s = await facetHarness(getDb())
    await createFacet(s.ctx, { code: "color", translations: EN })
    await expect(deleteFacet(s.ctx, { code: "missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    await expect(
      deleteFacetValue(s.ctx, { facetCode: "color", code: "missing" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(
      deleteFacetValue(s.ctx, { facetCode: "missing", code: "red" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})

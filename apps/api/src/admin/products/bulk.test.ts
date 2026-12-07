import { describe, expect, it } from "vitest"
import { harness, setupAndLogin } from "./__testing__/harness"

describe("admin product bulk endpoints", () => {
  it("create and delete return one result per entry", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()
    const item = (name: string, slug: string, sku: string) => ({
      translations: [{ lang: "en", name, slug }],
      variants: [{ sku, taxCategoryCode: "standard" }],
    })

    const created = await h.call(
      "products/createMany",
      {
        items: [
          item("One", "one", "B-1"),
          item("Two", "two", "B-2"),
          item("Three", "three", "B-1"),
        ],
      },
      cookie,
    )
    expect(created.status).toBe(200)
    const rows = (
      (await created.json()) as {
        json: { ok: boolean; index: number; value?: { publicId: string }; code?: string }[]
      }
    ).json
    expect(rows.map((row) => [row.index, row.ok, row.code])).toEqual([
      [0, true, undefined],
      [1, true, undefined],
      [2, false, "CONFLICT"],
    ])
    const ids = rows.flatMap((row) => (row.value ? [row.value.publicId] : []))

    const deleted = await h.call(
      "products/deleteMany",
      { items: ids.map((publicId) => ({ publicId, version: 0 })) },
      cookie,
    )
    expect(deleted.status).toBe(200)
    const results = (
      (await deleted.json()) as {
        json: { index: number; ok: boolean; value?: { publicId: string } }[]
      }
    ).json
    expect(results.map((row) => [row.index, row.ok])).toEqual([
      [0, true],
      [1, true],
    ])
    expect((await h.call("products/get", { publicId: ids[0] }, cookie)).status).toBe(404)
  })
})

describe("admin product createMany slug generation", () => {
  it("same-named entries in one call get distinct generated slugs", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()
    const created = await h.call(
      "products/createMany",
      {
        items: [
          {
            translations: [{ lang: "en", name: "Twin" }],
            variants: [{ sku: "TWIN-A", taxCategoryCode: "standard" }],
          },
          {
            translations: [{ lang: "en", name: "Twin" }],
            variants: [{ sku: "TWIN-B", taxCategoryCode: "standard" }],
          },
        ],
      },
      cookie,
    )
    expect(created.status).toBe(200)
    const rows = (
      (await created.json()) as {
        json: { index: number; ok: boolean; value?: { publicId: string } }[]
      }
    ).json
    expect(rows.map((row) => [row.index, row.ok])).toEqual([
      [0, true],
      [1, true],
    ])
    const slugs = await Promise.all(
      rows.map(async (row) => {
        const publicId = row.value?.publicId ?? ""
        const got = await h.call("products/get", { publicId }, cookie)
        const detail = (await got.json()) as { json: { translations: { slug: string }[] } }
        return detail.json.translations[0]?.slug
      }),
    )
    expect(slugs).toEqual(["twin", "twin-2"])
  })
})

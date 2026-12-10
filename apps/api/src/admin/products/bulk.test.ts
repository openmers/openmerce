import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "./__testing__/harness"

describe("admin product bulk endpoints", () => {
  it("create and delete return one result per entry", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const item = (name: string, slug: string, sku: string) => ({
      translations: [{ lang: "en", name, slug }],
      variants: [{ sku, taxCategoryCode: "standard" }],
    })

    const created = await products.createMany.$post({
      json: {
        items: [
          item("One", "one", "B-1"),
          item("Two", "two", "B-2"),
          item("Three", "three", "B-1"),
        ],
      },
    })
    expect(created.status).toBe(200)
    const rows = (await created.json()) as {
      ok: boolean
      index: number
      value?: { publicId: string }
      code?: string
    }[]
    expect(rows.map((row) => [row.index, row.ok, row.code])).toEqual([
      [0, true, undefined],
      [1, true, undefined],
      [2, false, "CONFLICT"],
    ])
    const ids = rows.flatMap((row) => (row.value ? [row.value.publicId] : []))

    const deleted = await products.deleteMany.$post({
      json: { items: ids.map((publicId) => ({ publicId, version: 0 })) },
    })
    expect(deleted.status).toBe(200)
    const results = (await deleted.json()) as {
      index: number
      ok: boolean
      value?: { publicId: string }
    }[]
    expect(results.map((row) => [row.index, row.ok])).toEqual([
      [0, true],
      [1, true],
    ])
    expect((await products.get.$post({ json: { publicId: ids[0] ?? "" } })).status).toBe(404)
  })
})

describe("admin product createMany slug generation", () => {
  it("same-named entries in one call get distinct generated slugs", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const created = await products.createMany.$post({
      json: {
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
    })
    expect(created.status).toBe(200)
    const rows = (await created.json()) as {
      index: number
      ok: boolean
      value?: { publicId: string }
    }[]
    expect(rows.map((row) => [row.index, row.ok])).toEqual([
      [0, true],
      [1, true],
    ])
    const slugs = await Promise.all(
      rows.map(async (row) => {
        const publicId = row.value?.publicId ?? ""
        const detail = (await (await products.get.$post({ json: { publicId } })).json()) as {
          translations: { slug: string }[]
        }
        return detail.translations[0]?.slug
      }),
    )
    expect(slugs).toEqual(["twin", "twin-2"])
  })
})

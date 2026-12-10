import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "./__testing__/harness"

type Row = {
  ok: boolean
  index: number
  value?: { status: string; publicId: string; version: number }
  code?: string
}

const item = (name: string, slug: string, sku: string) => ({
  translations: [{ lang: "en", name, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
})

describe("admin product upsertMany endpoint", () => {
  it("creates on the first run, reports unchanged on the second, updates on a change", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const call = async (items: ReturnType<typeof item>[]) => {
      const res = await products.upsertMany.$post({ json: { items } })
      expect(res.status).toBe(200)
      return (await res.json()) as Row[]
    }

    const first = await call([item("One", "one", "U-1"), item("Two", "two", "U-2")])
    expect(first.map((row) => [row.index, row.ok, row.value?.status])).toEqual([
      [0, true, "created"],
      [1, true, "created"],
    ])
    const publicId = first[0]?.value?.publicId ?? ""

    const second = await call([item("One", "one", "U-1"), item("Two", "two", "U-2")])
    expect(second.map((row) => row.value?.status)).toEqual(["unchanged", "unchanged"])
    expect(second[0]?.value).toMatchObject({ publicId, version: 0 })

    const third = await call([item("One Renamed", "one", "U-1")])
    expect(third[0]?.value).toMatchObject({ status: "updated", publicId, version: 1 })
    const detail = (await (await products.get.$post({ json: { publicId } })).json()) as {
      translations: { name: string }[]
    }
    expect(detail.translations[0]?.name).toBe("One Renamed")
  })

  it("keeps going after a bad entry and rejects more than 500 entries", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const res = await products.upsertMany.$post({
      json: { items: [item("A", "a", "V-1"), item("B", "a", "V-2"), item("C", "c", "V-3")] },
    })
    expect(res.status).toBe(200)
    const rows = (await res.json()) as Row[]
    expect(rows.map((row) => [row.index, row.ok, row.value?.status ?? row.code])).toEqual([
      [0, true, "created"],
      [1, false, "CONFLICT"],
      [2, true, "created"],
    ])

    const tooMany = {
      items: Array.from({ length: 501 }, (_, i) => item(`P${i}`, `p-${i}`, `W-${i}`)),
    }
    expect((await products.upsertMany.$post({ json: tooMany })).status).toBe(400)
  })
})

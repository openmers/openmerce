import { describe, expect, it } from "vitest"
import { harness, setupAndLogin } from "./__testing__/harness"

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
    const cookie = await setupAndLogin(h)
    h.setup()
    const call = async (items: unknown) => {
      const res = await h.call("products/upsertMany", { items }, cookie)
      expect(res.status).toBe(200)
      return (await res.json()) as { json: Row[] }
    }

    const first = await call([item("One", "one", "U-1"), item("Two", "two", "U-2")])
    expect(first.json.map((row) => [row.index, row.ok, row.value?.status])).toEqual([
      [0, true, "created"],
      [1, true, "created"],
    ])
    const publicId = first.json[0]?.value?.publicId ?? ""

    const second = await call([item("One", "one", "U-1"), item("Two", "two", "U-2")])
    expect(second.json.map((row) => row.value?.status)).toEqual(["unchanged", "unchanged"])
    expect(second.json[0]?.value).toMatchObject({ publicId, version: 0 })

    const third = await call([item("One Renamed", "one", "U-1")])
    expect(third.json[0]?.value).toMatchObject({ status: "updated", publicId, version: 1 })
    const detail = (await (await h.call("products/get", { publicId }, cookie)).json()) as {
      json: { translations: { name: string }[] }
    }
    expect(detail.json.translations[0]?.name).toBe("One Renamed")
  })

  it("keeps going after a bad entry and rejects more than 500 entries", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()
    const res = await h.call(
      "products/upsertMany",
      { items: [item("A", "a", "V-1"), item("B", "a", "V-2"), item("C", "c", "V-3")] },
      cookie,
    )
    expect(res.status).toBe(200)
    const rows = ((await res.json()) as { json: Row[] }).json
    expect(rows.map((row) => [row.index, row.ok, row.value?.status ?? row.code])).toEqual([
      [0, true, "created"],
      [1, false, "CONFLICT"],
      [2, true, "created"],
    ])

    const tooMany = {
      items: Array.from({ length: 501 }, (_, i) => item(`P${i}`, `p-${i}`, `W-${i}`)),
    }
    expect((await h.call("products/upsertMany", tooMany, cookie)).status).toBe(400)
  })
})

import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { loadRelatedProducts, RELATED_LIMIT, selectRelated } from "./relatedProducts"

const item = (id: string, slug = id) => ({
  product: id,
  slug,
  name: `Product ${id}`,
  sku: id.toUpperCase(),
  thumb: null,
  priceMin: 1000,
  priceMax: 1000,
  currency: "USD",
  stockBucket: "in_stock" as const,
  leadTimeDays: null,
})

function fakeClient(items: ReturnType<typeof item>[] = []) {
  const list = vi.fn().mockResolvedValue({ items, nextCursor: null })
  return { client: { catalog: { list } } as unknown as ShopClient, list }
}

describe("selectRelated", () => {
  it("keeps list order, drops the product itself and caps at the limit", () => {
    const items = [item("p_1"), item("p_2"), item("p_3"), item("p_4"), item("p_5"), item("p_6")]
    expect(selectRelated(items, "p_2").map((entry) => entry.product)).toEqual([
      "p_1",
      "p_3",
      "p_4",
      "p_5",
    ])
  })

  it("returns every remaining entry when fewer than the limit survive", () => {
    expect(selectRelated([item("p_1")], "p_2").map((entry) => entry.product)).toEqual(["p_1"])
    expect(selectRelated([], "p_1")).toEqual([])
  })
})

describe("loadRelatedProducts", () => {
  it("does one list read for the first collection with a spare slot and maps cards", async () => {
    const { client, list } = fakeClient([item("p_2", "lamp"), item("p_1", "self")])
    const cards = await loadRelatedProducts(
      client,
      { productId: "p_1", collection: "col_1" },
      "en",
      "en",
    )
    expect(list).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledWith({ collection: "col_1", limit: RELATED_LIMIT + 1 })
    expect(cards).toHaveLength(1)
    expect(cards[0]?.href).toBe("/products/lamp")
    expect(cards[0]?.name).toBe("Product p_2")
  })

  it("renders nothing and makes no call without a collection", async () => {
    const { client, list } = fakeClient([item("p_2")])
    expect(
      await loadRelatedProducts(client, { productId: "p_1", collection: null }, "en", "en"),
    ).toEqual([])
    expect(list).not.toHaveBeenCalled()
  })

  it("renders nothing when the list read fails", async () => {
    const { client, list } = fakeClient()
    list.mockRejectedValueOnce(new Error("boom"))
    expect(
      await loadRelatedProducts(client, { productId: "p_1", collection: "col_1" }, "en", "en"),
    ).toEqual([])
  })
})

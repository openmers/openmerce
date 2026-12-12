import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { loadRatedCards, loadRatingSummaries, ratingLabel } from "./ratings"

function fakeClient() {
  const summaries = vi.fn().mockResolvedValue({ items: [] })
  return { client: { reviews: { summaries } } as unknown as ShopClient, summaries }
}

describe("loadRatingSummaries", () => {
  it("keys the approved summaries by product id and drops empty ones", async () => {
    const { client, summaries } = fakeClient()
    summaries.mockResolvedValueOnce({
      items: [
        { productId: "prd_1", count: 12, average: 4.5 },
        { productId: "prd_2", count: 0, average: null },
        { productId: "prd_3", count: 1, average: null },
      ],
    })
    const map = await loadRatingSummaries(client, ["prd_1", "prd_2", "prd_3"])
    expect(map.get("prd_1")).toEqual({ count: 12, average: 4.5 })
    expect(map.has("prd_2")).toBe(false)
    expect(map.has("prd_3")).toBe(false)
  })

  it("dedupes ids before the single batch call", async () => {
    const { client, summaries } = fakeClient()
    await loadRatingSummaries(client, ["prd_1", "prd_1", "", "prd_2"])
    expect(summaries).toHaveBeenCalledTimes(1)
    expect(summaries).toHaveBeenCalledWith({ productIds: ["prd_1", "prd_2"] })
  })

  it("does no call without ids and treats a disabled app as no stars", async () => {
    const { client, summaries } = fakeClient()
    expect((await loadRatingSummaries(client, [])).size).toBe(0)
    expect(summaries).not.toHaveBeenCalled()
    summaries.mockRejectedValueOnce(new RpcError("APP_DISABLED"))
    expect((await loadRatingSummaries(client, ["prd_1"])).size).toBe(0)
  })

  it("returns no ratings when the read fails", async () => {
    const { client, summaries } = fakeClient()
    summaries.mockRejectedValueOnce(new RpcError("INTERNAL"))
    expect((await loadRatingSummaries(client, ["prd_1"])).size).toBe(0)
  })
})

describe("loadRatedCards", () => {
  it("attaches the summary to the matching card", async () => {
    const { client, summaries } = fakeClient()
    summaries.mockResolvedValueOnce({ items: [{ productId: "p_1", count: 2, average: 4 }] })
    const items = [
      {
        product: "p_1",
        slug: "lamp",
        name: "Lamp",
        sku: "L",
        thumb: null,
        priceMin: 1000,
        priceMax: 1000,
        currency: "USD",
        stockBucket: "in_stock" as const,
        leadTimeDays: null,
      },
      {
        product: "p_2",
        slug: "desk",
        name: "Desk",
        sku: "D",
        thumb: null,
        priceMin: 1000,
        priceMax: 1000,
        currency: "USD",
        stockBucket: "in_stock" as const,
        leadTimeDays: null,
      },
    ]
    const cards = await loadRatedCards(client, items, "en", "en")
    expect(cards[0]?.rating).toEqual({ count: 2, average: 4 })
    expect(cards[1]?.rating).toBeNull()
  })
})

describe("ratingLabel", () => {
  it("reads the average and count with correct plurals", () => {
    expect(ratingLabel({ count: 12, average: 4.5 })).toBe("4.5 out of 5, 12 reviews")
    expect(ratingLabel({ count: 1, average: 5 })).toBe("5 out of 5, 1 review")
  })
})

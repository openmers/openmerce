import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { loadProductReviews, parseReviewCursor, reviewNotice, runReviewAction } from "./reviews"

const PRODUCT = "/en/products/lamp"
const CONTEXT = { productPath: PRODUCT, signInPath: "/en/account/sign-in" }
const SUMMARY = { count: 2, average: 4, histogram: [0, 0, 0, 1, 1] as const }

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function review(id: string, rating = 5) {
  return {
    id,
    rating,
    title: null,
    body: "Great",
    displayName: "Ada",
    verifiedPurchase: false,
    locale: "en",
    createdAt: Date.UTC(2026, 0, 2),
  }
}

function fakeClient() {
  const list = vi.fn().mockResolvedValue({ items: [], nextCursor: null, summary: SUMMARY })
  const create = vi.fn().mockResolvedValue({ id: "rev_1", status: "pending" })
  const me = vi.fn().mockResolvedValue({})
  return {
    client: { reviews: { list, create }, account: { me } } as unknown as ShopClient,
    list,
    create,
    me,
  }
}

describe("runReviewAction", () => {
  it("submits a review and redirects back with the pending notice", async () => {
    const { client, create } = fakeClient()
    const target = await runReviewAction(
      form({ action: "review", productId: "prd_1", rating: "4", title: "Good", body: "Writes" }),
      client,
      CONTEXT,
    )
    expect(target).toBe(`${PRODUCT}?review=pending`)
    expect(create).toHaveBeenCalledWith({
      productId: "prd_1",
      rating: 4,
      title: "Good",
      body: "Writes",
      displayName: null,
    })
  })

  it("rejects an invalid rating or empty body without calling the API", async () => {
    const { client, create } = fakeClient()
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "9", body: "x" }),
        client,
        CONTEXT,
      ),
    ).toBe(`${PRODUCT}?review=invalid`)
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "5", body: "  " }),
        client,
        CONTEXT,
      ),
    ).toBe(`${PRODUCT}?review=invalid`)
    expect(create).not.toHaveBeenCalled()
  })

  it("sends a signed-out visitor to sign in", async () => {
    const { client, create } = fakeClient()
    create.mockRejectedValueOnce(new RpcError("UNAUTHENTICATED"))
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "5", body: "x" }),
        client,
        CONTEXT,
      ),
    ).toBe(CONTEXT.signInPath)
  })

  it("maps a second review, a rejected one and an off app to known codes", async () => {
    const { client, create } = fakeClient()
    create.mockRejectedValueOnce(new RpcError("ALREADY_REVIEWED"))
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "5", body: "x" }),
        client,
        CONTEXT,
      ),
    ).toBe(`${PRODUCT}?review=conflict`)
    create.mockRejectedValueOnce(new RpcError("INVALID_INPUT"))
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "5", body: "x" }),
        client,
        CONTEXT,
      ),
    ).toBe(`${PRODUCT}?review=invalid`)
    create.mockRejectedValueOnce(new RpcError("APP_DISABLED"))
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "5", body: "x" }),
        client,
        CONTEXT,
      ),
    ).toBe(PRODUCT)
    create.mockRejectedValueOnce(new RpcError("INTERNAL"))
    expect(
      await runReviewAction(
        form({ action: "review", productId: "p", rating: "5", body: "x" }),
        client,
        CONTEXT,
      ),
    ).toBe(`${PRODUCT}?review=failed`)
  })

  it("ignores a form that belongs to another action", async () => {
    const { client, create } = fakeClient()
    expect(await runReviewAction(form({ action: "add", productId: "p" }), client, CONTEXT)).toBe(
      PRODUCT,
    )
    expect(create).not.toHaveBeenCalled()
  })
})

describe("reviewNotice", () => {
  it("maps known codes and never echoes arbitrary text", () => {
    expect(reviewNotice(new URLSearchParams("review=pending"))).toContain("pending approval")
    expect(reviewNotice(new URLSearchParams("review=conflict"))).toContain("already reviewed")
    expect(reviewNotice(new URLSearchParams("review=call%20me"))).toBeNull()
    expect(reviewNotice(new URLSearchParams(""))).toBeNull()
    expect(reviewNotice(new URLSearchParams("review=constructor"))).toBeNull()
    expect(reviewNotice(new URLSearchParams("review=toString"))).toBeNull()
  })
})

describe("parseReviewCursor", () => {
  it("keeps a bounded cursor and drops anything else", () => {
    expect(parseReviewCursor("abc")).toBe("abc")
    expect(parseReviewCursor("  ")).toBeUndefined()
    expect(parseReviewCursor("x".repeat(513))).toBeUndefined()
    expect(parseReviewCursor(null)).toBeUndefined()
  })
})

describe("loadProductReviews", () => {
  it("is null when the app is off", async () => {
    const { client, list } = fakeClient()
    list.mockRejectedValueOnce(new RpcError("APP_DISABLED"))
    expect(await loadProductReviews(client, "prd_1", undefined, "en")).toBeNull()
  })

  it("is null without a product id", async () => {
    const { client, list } = fakeClient()
    expect(await loadProductReviews(client, null, undefined, "en")).toBeNull()
    expect(list).not.toHaveBeenCalled()
  })

  it("reads the first page with the signed-in flag", async () => {
    const { client, list } = fakeClient()
    list.mockResolvedValueOnce({
      items: [review("rev_1")],
      nextCursor: "c1",
      summary: SUMMARY,
    })
    const model = await loadProductReviews(client, "prd_1", undefined, "en")
    expect(model).toMatchObject({ count: 2, average: 4, nextCursor: "c1", signedIn: true })
    expect(model?.items).toHaveLength(1)
    expect(list).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledWith({ productId: "prd_1", limit: 10 })
  })

  it("appends the page behind the cursor so load more keeps the older list", async () => {
    const { client, list } = fakeClient()
    list
      .mockResolvedValueOnce({ items: [review("rev_1")], nextCursor: "c1", summary: SUMMARY })
      .mockResolvedValueOnce({ items: [review("rev_2")], nextCursor: "c2", summary: SUMMARY })
    const model = await loadProductReviews(client, "prd_1", "c1", "en")
    expect(model?.items.map((item) => item.id)).toEqual(["rev_1", "rev_2"])
    expect(model?.nextCursor).toBe("c2")
    expect(list).toHaveBeenNthCalledWith(2, {
      productId: "prd_1",
      cursor: "c1",
      limit: 10,
    })
  })

  it("reports a signed-out visitor so the page links to sign in", async () => {
    const { client, me } = fakeClient()
    me.mockRejectedValueOnce(new RpcError("UNAUTHENTICATED"))
    const model = await loadProductReviews(client, "prd_1", undefined, "en")
    expect(model?.signedIn).toBe(false)
  })

  it("maps the store reply body and its date, and leaves a missing reply null", async () => {
    const { client, list } = fakeClient()
    list.mockResolvedValueOnce({
      items: [
        {
          ...review("rev_1"),
          reply: { body: "Thanks for the kind words!", repliedAt: Date.UTC(2026, 0, 3) },
        },
        review("rev_2"),
      ],
      nextCursor: null,
      summary: SUMMARY,
    })
    const model = await loadProductReviews(client, "prd_1", undefined, "en")
    expect(model?.items[0]?.reply).toEqual({
      body: "Thanks for the kind words!",
      dateText: "Jan 3, 2026",
    })
    expect(model?.items[1]?.reply).toBeNull()
  })
})

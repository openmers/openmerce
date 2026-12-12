import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import {
  GUEST_ORDER_HEADERS,
  guestOrderToken,
  loadGuestOrder,
  submitGuestReorder,
  submitGuestReturn,
} from "./guestOrderPage"

function fakeClient(guest: ReturnType<typeof vi.fn>) {
  return { orders: { guest } } as unknown as ShopClient
}

const page = (query: string) => new URL(`https://shop.test/order${query}`)

describe("guest order page", () => {
  it("accepts only a plausible otk_ token from the query string", () => {
    expect(guestOrderToken(page("?token=%20otk_abc%20"))).toBe("otk_abc")
    expect(guestOrderToken(page(""))).toBeNull()
    expect(guestOrderToken(page("?token=otk_"))).toBeNull()
    expect(guestOrderToken(page("?token=ord_123"))).toBeNull()
    expect(guestOrderToken(page(`?token=otk_${"a".repeat(200)}`))).toBeNull()
  })

  it("never calls the API without a token", async () => {
    const guest = vi.fn()
    expect(await loadGuestOrder(fakeClient(guest), null)).toBeNull()
    expect(guest).not.toHaveBeenCalled()
  })

  it("returns the order for a valid token and null for an unknown one", async () => {
    const order = { id: "ord_1", number: "1001" }
    const guest = vi.fn().mockResolvedValueOnce({ order })
    expect(await loadGuestOrder(fakeClient(guest), "otk_good")).toBe(order)
    expect(guest).toHaveBeenCalledWith({ token: "otk_good" })

    guest.mockRejectedValueOnce(new RpcError("NOT_FOUND"))
    expect(await loadGuestOrder(fakeClient(guest), "otk_bad")).toBeNull()
  })

  it("lets other API failures surface instead of hiding them as not found", async () => {
    const guest = vi.fn().mockRejectedValue(new RpcError("INTERNAL"))
    await expect(loadGuestOrder(fakeClient(guest), "otk_x")).rejects.toBeInstanceOf(RpcError)
  })

  it("is never cached or indexed and never sends its query as a referrer", () => {
    expect(GUEST_ORDER_HEADERS).toEqual({
      "cache-control": "no-store",
      "referrer-policy": "strict-origin",
      "x-robots-tag": "noindex",
    })
  })
})

describe("guest buy again", () => {
  const reorderClient = (apply: ReturnType<typeof vi.fn>) =>
    ({ reorder: { apply } }) as unknown as ShopClient

  it("sends the token and redirects to the cart with only the skipped count in the URL", async () => {
    const apply = vi.fn().mockResolvedValue({ added: 2, skipped: ["A", "B"] })
    const visitor = { cookie: "sid=1", responseCookies: ["sid=2; Path=/"] }
    const result = await submitGuestReorder(reorderClient(apply), visitor, "otk_secret", "/cart")
    expect(apply).toHaveBeenCalledWith({ token: "otk_secret" })
    if (!("response" in result)) throw new Error("expected a redirect")
    expect(result.response.status).toBe(303)
    const location = result.response.headers.get("location") ?? ""
    expect(location).toBe("/cart?reordered=1&skipped=2")
    expect(location).not.toContain("otk_secret")
    expect(result.response.headers.get("set-cookie")).toContain("sid=2")
  })

  it("answers the same page with an error instead of redirecting the token", async () => {
    const apply = vi.fn().mockRejectedValue(new RpcError("NOT_FOUND"))
    expect(await submitGuestReorder(reorderClient(apply), {}, "otk_x", "/cart")).toEqual({
      error: "reorder_failed",
    })
  })
})

describe("guest return form", () => {
  type Order = Parameters<typeof submitGuestReturn>[3]
  const order = { lines: [{ id: "itm_1", quantity: 2, returnableQuantity: 2 }] } as unknown as Order
  const form = (fields: Record<string, string>) => {
    const data = new FormData()
    for (const [name, value] of Object.entries(fields)) data.set(name, value)
    return data
  }
  const returnsClient = (request: ReturnType<typeof vi.fn>) =>
    ({ returns: { request } }) as unknown as ShopClient

  it("sends the token, the order's lines and the form's idempotency key", async () => {
    const request = vi.fn().mockResolvedValue({ id: "ret_1" })
    const headers: Record<string, string> = {}
    const data = form({ kind: "withdrawal", "quantity-itm_1": "1", idempotencyKey: "key-12345678" })
    const outcome = await submitGuestReturn(returnsClient(request), headers, "otk_a", order, data)
    expect(outcome).toEqual({ status: "return_requested", error: null })
    expect(request).toHaveBeenCalledWith({
      token: "otk_a",
      lines: [{ orderLineId: "itm_1", quantity: 1 }],
      kind: "withdrawal",
    })
    expect(headers["Idempotency-Key"]).toBe("key-12345678")
  })

  it("stops invalid forms before the API and maps API refusals", async () => {
    const request = vi.fn().mockRejectedValue(new RpcError("WINDOW_CLOSED"))
    const client = returnsClient(request)
    expect(await submitGuestReturn(client, {}, "otk_a", order, form({ kind: "other" }))).toEqual({
      status: null,
      error: "no_items",
    })
    expect(request).not.toHaveBeenCalled()
    const data = form({ kind: "other", "quantity-itm_1": "2" })
    expect(await submitGuestReturn(client, {}, "otk_a", order, data)).toEqual({
      status: null,
      error: "window_closed",
    })
  })

  it("caps the form at the returnable quantity, not the ordered quantity", async () => {
    const request = vi.fn().mockResolvedValue({ id: "ret_1" })
    const client = returnsClient(request)
    const partiallyReturned = {
      lines: [{ id: "itm_1", quantity: 5, returnableQuantity: 2 }],
    } as unknown as Order
    const over = form({ kind: "other", "quantity-itm_1": "3" })
    expect(await submitGuestReturn(client, {}, "otk_a", partiallyReturned, over)).toEqual({
      status: null,
      error: "quantity_too_large",
    })
    expect(request).not.toHaveBeenCalled()
    const atCap = form({ kind: "other", "quantity-itm_1": "2" })
    expect(await submitGuestReturn(client, {}, "otk_a", partiallyReturned, atCap)).toEqual({
      status: "return_requested",
      error: null,
    })
  })

  it("ignores lines with no returnable units left", async () => {
    const request = vi.fn()
    const client = returnsClient(request)
    const exhausted = {
      lines: [{ id: "itm_1", quantity: 3, returnableQuantity: 0 }],
    } as unknown as Order
    const data = form({ kind: "other", "quantity-itm_1": "1" })
    expect(await submitGuestReturn(client, {}, "otk_a", exhausted, data)).toEqual({
      status: null,
      error: "no_items",
    })
    expect(request).not.toHaveBeenCalled()
  })
})

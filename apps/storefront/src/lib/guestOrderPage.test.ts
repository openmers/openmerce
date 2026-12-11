import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { GUEST_ORDER_HEADERS, guestOrderToken, loadGuestOrder } from "./guestOrderPage"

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

  it("is never cached, indexed or sent as a referrer", () => {
    expect(GUEST_ORDER_HEADERS).toEqual({
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    })
  })
})

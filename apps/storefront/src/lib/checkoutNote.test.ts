import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { runCheckoutAction } from "./checkout"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function context() {
  return { checkoutPath: "/checkout", cartPath: "/cart", headers: {} }
}

function client() {
  const checkout = { reserve: vi.fn().mockResolvedValue({ next: { kind: "placed" }, order: null }) }
  return { client: { checkout } as unknown as ShopClient, checkout }
}

describe("checkout order note", () => {
  it("forwards a trimmed note with the place request", async () => {
    const { client: shop, checkout } = client()
    await runCheckoutAction(
      form({
        action: "place",
        paymentMethod: "cod",
        idempotencyKey: "key-12345678",
        note: "  Leave at the door  ",
      }),
      shop,
      context(),
    )
    expect(checkout.reserve).toHaveBeenCalledWith({
      paymentMethod: "cod",
      note: "Leave at the door",
    })
  })

  it("omits a blank note", async () => {
    const { client: shop, checkout } = client()
    await runCheckoutAction(
      form({ action: "place", paymentMethod: "cod", idempotencyKey: "key-12345678", note: "   " }),
      shop,
      context(),
    )
    expect(checkout.reserve).toHaveBeenCalledWith({ paymentMethod: "cod" })
  })
})

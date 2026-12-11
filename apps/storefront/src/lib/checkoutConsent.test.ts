import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { runCheckoutAction } from "./checkout"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

const context = { checkoutPath: "/checkout", cartPath: "/cart", headers: {} }

function client(reserve: ReturnType<typeof vi.fn>) {
  return {
    cart: { setAddress: vi.fn(), setShippingMethod: vi.fn() },
    checkout: { reserve },
  } as unknown as ShopClient
}

describe("checkout terms consent", () => {
  it("forwards consent checkbox values with the reservation", async () => {
    const reserve = vi.fn().mockResolvedValue({ next: { kind: "placed" }, order: null })
    await runCheckoutAction(
      form({
        action: "place",
        paymentMethod: "card",
        consents: "terms",
        idempotencyKey: "key-12345678",
      }),
      client(reserve),
      context,
    )
    expect(reserve).toHaveBeenCalledWith({ paymentMethod: "card", consents: ["terms"] })
  })

  it("maps a required terms error to the terms message", async () => {
    const reserve = vi.fn().mockRejectedValue(new RpcError("TERMS_REQUIRED"))
    const result = await runCheckoutAction(
      form({ action: "place", paymentMethod: "card", idempotencyKey: "key-12345678" }),
      client(reserve),
      context,
    )
    expect(result).toMatchObject({ kind: "error", code: "terms_required" })
  })
})

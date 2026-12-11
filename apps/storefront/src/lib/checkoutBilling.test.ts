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

function fakeClient() {
  const cart = { setAddress: vi.fn().mockResolvedValue({ cart: null }) }
  return { client: { cart } as unknown as ShopClient, cart }
}

describe("runCheckoutAction billing address", () => {
  it("sends a separate billing address with company and tax number", async () => {
    const { client, cart } = fakeClient()
    const result = await runCheckoutAction(
      form({
        action: "address",
        email: "a@example.com",
        addressLine1: "Main 1",
        city: "Berlin",
        country: "DE",
        billing_addressLine1: "Office 2",
        billing_city: "Hamburg",
        billing_country: "de",
        billing_company: "ACME",
        billing_taxId: "DE123456789",
        billing_taxIdType: "vat",
      }),
      client,
      context(),
    )
    expect(result).toEqual({ kind: "redirect", location: "/checkout" })
    expect(cart.setAddress).toHaveBeenCalledWith({
      email: "a@example.com",
      shipping: { addressLine1: "Main 1", city: "Berlin", country: "DE" },
      billing: {
        addressLine1: "Office 2",
        city: "Hamburg",
        country: "DE",
        company: "ACME",
        taxId: "DE123456789",
        taxIdType: "vat",
      },
    })
  })

  it("omits billing when the section is empty", async () => {
    const { client, cart } = fakeClient()
    await runCheckoutAction(
      form({
        action: "address",
        email: "a@example.com",
        addressLine1: "Main 1",
        city: "Berlin",
        country: "DE",
        billing_addressLine1: "",
        billing_city: "",
        billing_country: "",
      }),
      client,
      context(),
    )
    expect(cart.setAddress).toHaveBeenCalledWith({
      email: "a@example.com",
      shipping: { addressLine1: "Main 1", city: "Berlin", country: "DE" },
    })
  })

  it("rejects a partially filled billing address", async () => {
    const { client, cart } = fakeClient()
    const result = await runCheckoutAction(
      form({
        action: "address",
        email: "a@example.com",
        addressLine1: "Main 1",
        city: "Berlin",
        country: "DE",
        billing_company: "ACME",
      }),
      client,
      context(),
    )
    expect(result).toMatchObject({ kind: "error", code: "billing_invalid" })
    expect(cart.setAddress).not.toHaveBeenCalled()
  })
})

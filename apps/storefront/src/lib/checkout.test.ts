import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { runCheckoutAction, safeRedirectUrl } from "./checkout"
import { checkoutPath, resolveCheckoutRoute } from "./checkoutRoutes"

const INFO = { code: "default", defaultLang: "en", langs: ["en", "tr"] }

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function context(headers: Record<string, string> = {}) {
  return { checkoutPath: "/checkout", cartPath: "/cart", headers }
}

function fakeClient(overrides: Partial<Record<string, unknown>> = {}) {
  const cart = {
    setAddress: vi.fn().mockResolvedValue({ cart: null }),
    setShippingMethod: vi.fn().mockResolvedValue({ cart: null }),
  }
  const checkout = { reserve: vi.fn() }
  const client = { cart, checkout, ...overrides } as unknown as ShopClient
  return { client, cart, checkout }
}

describe("runCheckoutAction address", () => {
  it("saves the email and the address, dropping blank optional fields", async () => {
    const { client, cart } = fakeClient()
    const result = await runCheckoutAction(
      form({
        action: "address",
        email: "a@example.com",
        addressLine1: "Main 1",
        addressLine2: "",
        city: "Berlin",
        country: "de",
        phone: "",
      }),
      client,
      context(),
    )
    expect(result).toEqual({ kind: "redirect", location: "/checkout" })
    expect(cart.setAddress).toHaveBeenCalledWith({
      email: "a@example.com",
      shipping: { addressLine1: "Main 1", city: "Berlin", country: "DE" },
    })
  })

  it("requires an email before calling the API", async () => {
    const { client, cart } = fakeClient()
    const result = await runCheckoutAction(
      form({ action: "address", addressLine1: "Main 1", city: "Berlin", country: "DE" }),
      client,
      context(),
    )
    expect(result).toMatchObject({ kind: "error", code: "email_required" })
    expect(cart.setAddress).not.toHaveBeenCalled()
  })

  it("rejects an address missing required fields or a non-2-letter country", async () => {
    const { client } = fakeClient()
    const missing = await runCheckoutAction(
      form({ action: "address", email: "a@example.com", city: "Berlin", country: "DE" }),
      client,
      context(),
    )
    expect(missing).toMatchObject({ kind: "error", code: "address_invalid" })
    const country = await runCheckoutAction(
      form({
        action: "address",
        email: "a@example.com",
        addressLine1: "Main 1",
        city: "Berlin",
        country: "USA",
      }),
      client,
      context(),
    )
    expect(country).toMatchObject({ kind: "error", code: "address_invalid" })
  })
})

describe("runCheckoutAction shipping", () => {
  it("saves the chosen method", async () => {
    const { client, cart } = fakeClient()
    const result = await runCheckoutAction(
      form({ action: "shipping", method: "std" }),
      client,
      context(),
    )
    expect(result).toEqual({ kind: "redirect", location: "/checkout" })
    expect(cart.setShippingMethod).toHaveBeenCalledWith({ method: "std" })
  })

  it("rejects a missing method", async () => {
    const { client } = fakeClient()
    const result = await runCheckoutAction(form({ action: "shipping" }), client, context())
    expect(result).toMatchObject({ kind: "error", code: "shipping_failed" })
  })
})

describe("runCheckoutAction place", () => {
  it("forwards the idempotency key and the cart version, and follows an https redirect", async () => {
    const headers: Record<string, string> = {}
    const { client, checkout } = fakeClient()
    checkout.reserve.mockResolvedValue({
      next: { kind: "redirect", url: "https://pay.example.com/session" },
    })
    const result = await runCheckoutAction(
      form({
        action: "place",
        paymentMethod: "card",
        version: "3",
        idempotencyKey: "key-12345678",
      }),
      client,
      context(headers),
    )
    expect(result).toEqual({ kind: "redirect", location: "https://pay.example.com/session" })
    expect(headers["Idempotency-Key"]).toBe("key-12345678")
    expect(checkout.reserve).toHaveBeenCalledWith({ paymentMethod: "card", version: 3 })
  })

  it("accepts a localhost http redirect but rejects another http host and a bad scheme", async () => {
    const { client, checkout } = fakeClient()
    checkout.reserve.mockResolvedValue({
      next: { kind: "redirect", url: "http://localhost:3000/pay" },
    })
    expect(
      await runCheckoutAction(
        form({ action: "place", paymentMethod: "card", idempotencyKey: "key-12345678" }),
        client,
        context(),
      ),
    ).toMatchObject({ kind: "redirect" })

    checkout.reserve.mockResolvedValue({
      next: { kind: "redirect", url: "http://evil.example.com/pay" },
    })
    expect(
      await runCheckoutAction(
        form({ action: "place", paymentMethod: "card", idempotencyKey: "key-12345678" }),
        client,
        context(),
      ),
    ).toMatchObject({ kind: "error", code: "payment_failed" })
    expect(safeRedirectUrl("javascript:alert(1)")).toBeNull()
  })

  it("renders bank transfer instructions directly for a pending result", async () => {
    const { client, checkout } = fakeClient()
    checkout.reserve.mockResolvedValue({
      next: { kind: "pending", instructions: { iban: "TR00", reference: "rsv_1" } },
    })
    const result = await runCheckoutAction(
      form({ action: "place", paymentMethod: "bankTransfer", idempotencyKey: "key-12345678" }),
      client,
      context(),
    )
    expect(result).toEqual({
      kind: "pending",
      instructions: { iban: "TR00", reference: "rsv_1" },
    })
  })

  it("returns the order number for a placed result", async () => {
    const { client, checkout } = fakeClient()
    checkout.reserve.mockResolvedValue({
      next: { kind: "placed" },
      order: { id: "ord_1", number: "1001" },
    })
    const result = await runCheckoutAction(
      form({ action: "place", paymentMethod: "cod", idempotencyKey: "key-12345678" }),
      client,
      context(),
    )
    expect(result).toEqual({ kind: "placed", orderNumber: "1001" })
  })

  it("maps reserve errors to known checkout codes", async () => {
    const cases: [unknown, string][] = [
      [new RpcError("CART_CHANGED"), "cart_changed"],
      [new RpcError("NOT_FOUND"), "cart_empty"],
      [new Error("boom"), "checkout_failed"],
    ]
    for (const [error, code] of cases) {
      const { client, checkout } = fakeClient()
      checkout.reserve.mockRejectedValue(error)
      const result = await runCheckoutAction(
        form({ action: "place", paymentMethod: "card", idempotencyKey: "key-12345678" }),
        client,
        context(),
      )
      expect(result).toMatchObject({ kind: "error", code })
    }
  })

  it("rejects an unknown action", async () => {
    const { client } = fakeClient()
    const result = await runCheckoutAction(form({ action: "explode" }), client, context())
    expect(result).toMatchObject({ kind: "error", code: "checkout_failed" })
  })
})

describe("resolveCheckoutRoute", () => {
  it("uses the default language without a prefix", () => {
    expect(resolveCheckoutRoute(undefined, INFO, "checkout")).toEqual({
      route: {
        lang: "en",
        checkoutPath: "/checkout",
        returnPath: "/checkout/return",
        cartPath: "/cart",
      },
    })
  })

  it("redirects the default-language prefix and 404s an unknown prefix", () => {
    expect(resolveCheckoutRoute("en", INFO, "return")).toEqual({ redirect: "/checkout/return" })
    expect(resolveCheckoutRoute("xx", INFO, "checkout")).toBeNull()
  })

  it("matches a known language case-insensitively with its localized cart path", () => {
    expect(resolveCheckoutRoute("TR", INFO, "checkout")).toEqual({
      route: {
        lang: "tr",
        checkoutPath: "/tr/checkout",
        returnPath: "/tr/checkout/return",
        cartPath: "/tr/sepet",
      },
    })
    expect(checkoutPath("tr", "en")).toBe("/tr/checkout")
  })
})

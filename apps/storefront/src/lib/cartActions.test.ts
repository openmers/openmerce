import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { runCartAction } from "./cartActions"

const CART = "/cart"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function fakeClient(overrides: Partial<Record<string, unknown>> = {}) {
  const cart = {
    addLine: vi.fn().mockResolvedValue({ cart: null }),
    updateLine: vi.fn().mockResolvedValue({ cart: null }),
    removeLine: vi.fn().mockResolvedValue({ cart: null }),
    applyCoupon: vi.fn().mockResolvedValue({ cart: null }),
    removeCoupon: vi.fn().mockResolvedValue({ cart: null }),
    ...overrides,
  }
  return { client: { cart } as unknown as ShopClient, cart }
}

describe("runCartAction", () => {
  it("adds a line", async () => {
    const { client, cart } = fakeClient()
    const target = await runCartAction(
      form({ action: "add", variant: "var_1", quantity: "2" }),
      client,
      CART,
    )
    expect(target).toBe(CART)
    expect(cart.addLine).toHaveBeenCalledWith({ variant: "var_1", quantity: 2 })
  })

  it("updates a line", async () => {
    const { client, cart } = fakeClient()
    const target = await runCartAction(
      form({ action: "update", variant: "var_1", lineKey: "", quantity: "3" }),
      client,
      CART,
    )
    expect(target).toBe(CART)
    expect(cart.updateLine).toHaveBeenCalledWith({ variant: "var_1", lineKey: "", quantity: 3 })
  })

  it("removes a line", async () => {
    const { client, cart } = fakeClient()
    const target = await runCartAction(
      form({ action: "remove", variant: "var_1", lineKey: "" }),
      client,
      CART,
    )
    expect(target).toBe(CART)
    expect(cart.removeLine).toHaveBeenCalledWith({ variant: "var_1", lineKey: "" })
  })

  it("applies and removes a coupon", async () => {
    const { client, cart } = fakeClient()
    expect(
      await runCartAction(form({ action: "coupon-apply", code: "SPRING" }), client, CART),
    ).toBe(CART)
    expect(cart.applyCoupon).toHaveBeenCalledWith({ code: "SPRING" })
    expect(
      await runCartAction(form({ action: "coupon-remove", code: "SPRING" }), client, CART),
    ).toBe(CART)
    expect(cart.removeCoupon).toHaveBeenCalledWith({ code: "SPRING" })
  })

  it("rejects an unknown action", async () => {
    const { client } = fakeClient()
    expect(await runCartAction(form({ action: "explode" }), client, CART)).toBe(
      `${CART}?error=unknown_action`,
    )
  })

  it("rejects a bad quantity without calling the API", async () => {
    const { client, cart } = fakeClient()
    const target = await runCartAction(
      form({ action: "add", variant: "var_1", quantity: "0" }),
      client,
      CART,
    )
    expect(target).toBe(`${CART}?error=invalid_quantity`)
    expect(cart.addLine).not.toHaveBeenCalled()
  })

  it("maps an API error to the action's failure code", async () => {
    const { client } = fakeClient({
      addLine: vi.fn().mockRejectedValue(new Error("boom")),
    })
    const target = await runCartAction(
      form({ action: "add", variant: "var_1", quantity: "1" }),
      client,
      CART,
    )
    expect(target).toBe(`${CART}?error=add_failed`)
  })

  it("sends submitted personalization on add", async () => {
    const { client, cart } = fakeClient()
    await runCartAction(
      form({
        action: "add",
        variant: "var_1",
        quantity: "1",
        "personalization[text][engraving]": "Ada",
        "personalization[boolean][gift]": "on",
      }),
      client,
      CART,
    )
    expect(cart.addLine).toHaveBeenCalledWith({
      variant: "var_1",
      quantity: 1,
      personalization: { engraving: "Ada", gift: true },
    })
  })

  it("reports a refused personalization with its own error code", async () => {
    const { client } = fakeClient({
      addLine: vi.fn().mockRejectedValue(new RpcError("INVALID_INPUT", { data: { key: "photo" } })),
    })
    const target = await runCartAction(
      form({ action: "add", variant: "var_1", quantity: "1" }),
      client,
      CART,
    )
    expect(target).toBe(`${CART}?error=personalization_failed`)
  })

  it("refuses an image the API will not take, without adding the line", async () => {
    const { client, cart } = fakeClient()
    const create = vi.fn().mockRejectedValue(new RpcError("INVALID_INPUT"))
    Object.assign(client, { uploads: { create } })
    const data = form({ action: "add", variant: "var_1", quantity: "1" })
    data.set("personalization[image][photo]", new File(["<svg/>"], "a.svg", { type: "image/svg" }))
    const target = await runCartAction(data, client, CART)
    expect(target).toBe(`${CART}?error=personalization_failed`)
    expect(cart.addLine).not.toHaveBeenCalled()
  })
})

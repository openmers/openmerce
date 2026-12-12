import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { backInStockNotice, loadBackInStock, runBackInStockAction } from "./backInStock"

const PRODUCT = "/products/lamp"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function fakeClient(overrides: Partial<Record<"status" | "subscribe", unknown>> = {}) {
  const backInStock = {
    status: vi.fn().mockResolvedValue({ email: null }),
    subscribe: vi.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  }
  return { client: { backInStock } as unknown as ShopClient, backInStock }
}

const signUp = { action: "back-in-stock", variantId: "var_1", email: "ada@example.com" }

describe("runBackInStockAction", () => {
  it("subscribes and redirects back with a notice code", async () => {
    const { client, backInStock } = fakeClient()
    expect(await runBackInStockAction(form(signUp), client, PRODUCT)).toBe(
      `${PRODUCT}?stock=subscribed`,
    )
    expect(backInStock.subscribe).toHaveBeenCalledWith({
      variantId: "var_1",
      email: "ada@example.com",
    })
  })

  it("leaves other product forms alone", async () => {
    const { client, backInStock } = fakeClient()
    expect(await runBackInStockAction(form({ action: "add" }), client, PRODUCT)).toBeNull()
    expect(backInStock.subscribe).not.toHaveBeenCalled()
  })

  it("maps API errors to notice codes", async () => {
    const cases: [string, string][] = [
      ["ALREADY_AVAILABLE", `${PRODUCT}?stock=available`],
      ["INVALID_INPUT", `${PRODUCT}?stock=invalid`],
      ["RATE_LIMITED", `${PRODUCT}?stock=rate`],
      ["APP_DISABLED", PRODUCT],
      ["INTERNAL", `${PRODUCT}?stock=failed`],
    ]
    for (const [code, target] of cases) {
      const { client } = fakeClient({ subscribe: vi.fn().mockRejectedValue(new RpcError(code)) })
      expect(await runBackInStockAction(form(signUp), client, PRODUCT)).toBe(target)
    }
    const { client } = fakeClient()
    expect(await runBackInStockAction(form({ ...signUp, email: " " }), client, PRODUCT)).toBe(
      `${PRODUCT}?stock=invalid`,
    )
  })
})

describe("loadBackInStock", () => {
  it("hides the form while the app is disabled", async () => {
    const { client } = fakeClient({
      status: vi.fn().mockRejectedValue(new RpcError("APP_DISABLED")),
    })
    expect(await loadBackInStock(client, new URLSearchParams())).toBeNull()
  })

  it("pre-fills the signed-in address and reads only known notice codes", async () => {
    const { client } = fakeClient({
      status: vi.fn().mockResolvedValue({ email: "ada@example.com" }),
    })
    expect(await loadBackInStock(client, new URLSearchParams("stock=subscribed"))).toEqual({
      email: "ada@example.com",
      notice: backInStockNotice(new URLSearchParams("stock=subscribed")),
    })
    expect(backInStockNotice(new URLSearchParams("stock=<script>"))).toBeNull()
  })
})

describe("backInStockNotice", () => {
  it("ignores codes inherited from Object.prototype", () => {
    expect(backInStockNotice(new URLSearchParams("stock=subscribed"))).toContain("e-mail you")
    expect(backInStockNotice(new URLSearchParams("stock=constructor"))).toBeNull()
    expect(backInStockNotice(new URLSearchParams("stock=toString"))).toBeNull()
  })
})

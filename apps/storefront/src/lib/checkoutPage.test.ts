import { RpcError } from "@openmers/contract/client"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { type CheckoutPageContext, handleCheckoutPage } from "./checkoutPage"

const api = vi.hoisted(() => ({
  checkout: { return: vi.fn() },
}))

vi.mock("./api", () => ({
  createShopApi: () => api,
  getChannelInfo: async () => ({ code: "main", defaultLang: "en", langs: ["en"] }),
}))

function context(query: string): CheckoutPageContext {
  return {
    request: { method: "GET", headers: new Headers(), formData: async () => new FormData() },
    url: new URL(`https://shop.test/checkout/return${query}`),
    params: {},
    response: { status: 200, headers: new Headers() },
    redirect: (location, status) => new Response(null, { status, headers: { location } }),
  }
}

beforeEach(() => {
  api.checkout.return.mockReset()
  api.checkout.return.mockResolvedValue({
    status: "placed",
    order: { number: "1001" },
    guestToken: null,
  })
})

describe("checkout return page reservation", () => {
  it.each([
    ["empty", "", 200, false],
    ["64 chars", "r".repeat(64), 200, true],
    ["65 chars", "r".repeat(65), 404, false],
    ["5000 chars", "r".repeat(5000), 404, false],
  ])("%s", async (_name, reservation, status, called) => {
    const Astro = context(`?reservation=${reservation}`)
    const result = await handleCheckoutPage(Astro, "return")
    if (!("view" in result) || result.view !== "return") throw new Error("expected return view")
    expect(Astro.response.status).toBe(status)
    expect(api.checkout.return).toHaveBeenCalledTimes(called ? 1 : 0)
    expect(result.props.status).toBe(called ? "placed" : "not_found")
    if (called) expect(api.checkout.return).toHaveBeenCalledWith({ reservation })
  })

  it("maps an API NOT_FOUND to the 404 not_found view and rethrows other errors", async () => {
    api.checkout.return.mockRejectedValueOnce(new RpcError("NOT_FOUND"))
    const Astro = context("?reservation=res_1")
    const result = await handleCheckoutPage(Astro, "return")
    expect(Astro.response.status).toBe(404)
    expect("view" in result && result.view === "return" && result.props.status).toBe("not_found")

    api.checkout.return.mockRejectedValueOnce(new RpcError("INTERNAL"))
    await expect(handleCheckoutPage(context("?reservation=res_2"), "return")).rejects.toThrow()
  })
})

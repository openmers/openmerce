import { afterEach, describe, expect, it, vi } from "vitest"
import { createShopApi } from "./api"

describe("forwarded client address", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("appends the socket address after whatever the client sent", async () => {
    let sent = new Headers()
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent = new Headers(init.headers)
      return Response.json({})
    })
    const api = createShopApi(undefined, {
      xForwardedFor: "198.51.100.9",
      clientAddress: "203.0.113.7",
    })
    await api.cart.get().catch(() => {})
    expect(sent.get("x-forwarded-for")).toBe("198.51.100.9, 203.0.113.7")
  })
})

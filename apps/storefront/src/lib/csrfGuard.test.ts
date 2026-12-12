import { describe, expect, it } from "vitest"
import { isCrossSiteRequest } from "./csrfGuard"

const req = (path: string, method: string, headers: Record<string, string> = {}) =>
  new Request(`http://shop.test${path}`, { method, headers: { host: "shop.test", ...headers } })

describe("isCrossSiteRequest", () => {
  it("lets a one-click unsubscribe POST through without an Origin", () => {
    expect(isCrossSiteRequest(req("/unsubscribe?token=t", "POST"))).toBe(false)
  })
  it("rejects the same Origin-less POST to another path", () => {
    expect(isCrossSiteRequest(req("/cart", "POST"))).toBe(true)
  })
  it("passes a same-origin POST", () => {
    expect(isCrossSiteRequest(req("/cart", "POST", { origin: "http://shop.test" }))).toBe(false)
  })
  it("rejects a cross-origin or null-origin POST to other paths", () => {
    expect(isCrossSiteRequest(req("/cart", "POST", { origin: "http://evil.test" }))).toBe(true)
    expect(isCrossSiteRequest(req("/cart", "POST", { origin: "null" }))).toBe(true)
  })
  it("leaves safe methods untouched", () => {
    expect(isCrossSiteRequest(req("/cart", "GET", { origin: "http://evil.test" }))).toBe(false)
    expect(isCrossSiteRequest(req("/cart", "HEAD"))).toBe(false)
  })
})

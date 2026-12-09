import { describe, expect, it } from "vitest"
import { needsNoStore } from "./cacheHeader"

const req = (headers: Record<string, string> = {}) => new Request("http://x.test/", { headers })

describe("needsNoStore", () => {
  it("is false for an anonymous response without cookies", () => {
    expect(needsNoStore(req(), new Response("ok"))).toBe(false)
  })
  it("is true when the request carries a cookie or the response sets one", () => {
    expect(needsNoStore(req({ cookie: "a=1" }), new Response("ok"))).toBe(true)
    expect(needsNoStore(req(), new Response("ok", { headers: { "set-cookie": "a=1" } }))).toBe(true)
  })
  it("keeps a header the page chose itself", () => {
    const res = new Response("ok", { headers: { "cache-control": "public, max-age=60" } })
    expect(needsNoStore(req({ cookie: "a=1" }), res)).toBe(false)
  })
})

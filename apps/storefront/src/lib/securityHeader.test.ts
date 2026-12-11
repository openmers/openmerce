import { describe, expect, it } from "vitest"
import { applyBaseSecurityHeaders } from "./securityHeader"

const run = (url: string, init: Record<string, string> = {}, response = new Response("x")) => {
  applyBaseSecurityHeaders(new Request(url, { headers: init }), response)
  return response.headers
}

describe("applyBaseSecurityHeaders", () => {
  it("adds nosniff and a referrer policy, with HSTS only over https", () => {
    const plain = run("http://shop.test/")
    expect(plain.get("x-content-type-options")).toBe("nosniff")
    expect(plain.get("referrer-policy")).toBe("strict-origin-when-cross-origin")
    expect(plain.has("strict-transport-security")).toBe(false)
    expect(run("https://shop.test/").has("strict-transport-security")).toBe(true)
    const proxied = run("http://shop.test/", { "x-forwarded-proto": "https" })
    expect(proxied.has("strict-transport-security")).toBe(true)
  })

  it("keeps a referrer policy the page already set", () => {
    const page = new Response("x", { headers: { "referrer-policy": "strict-origin" } })
    expect(run("http://shop.test/", {}, page).get("referrer-policy")).toBe("strict-origin")
  })
})

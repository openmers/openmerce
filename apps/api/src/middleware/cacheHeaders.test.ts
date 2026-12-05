import { type Channel, type ChannelSnapshot, indexDomains } from "@openmers/core"
import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import type { AppEnv } from "../http/env"
import type { ApiInitialContext } from "../orpc/base"
import { cacheHeaders, responseCacheHeaders } from "./cacheHeaders"

const HOST = "shop.test"

function fakeSnapshot(): ChannelSnapshot {
  const channel = {
    publicId: "chn_0000000001",
    code: "main",
    defaultLang: "en",
    defaultCurrency: "USD",
    domains: [{ domain: HOST, isPrimary: true, secondaryMode: "serve", defaultLang: null }],
  } as unknown as Channel
  return { channels: [channel], byDomain: indexDomains([channel]), version: 1 }
}

function testApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  app.use("*", async (c, next) => {
    c.set("apiContext", {
      snapshot: fakeSnapshot(),
      host: HOST,
      channelHeader: null,
    } as unknown as ApiInitialContext)
    await next()
  })
  app.use("*", cacheHeaders())
  app.get("/api/health", (c) => {
    if (c.req.header("x-test-set-cookie")) {
      c.header("Set-Cookie", "om_s=abc; HttpOnly")
      if (c.req.header("x-test-public")) {
        c.header("Cache-Control", "public, max-age=60, s-maxage=120")
        c.header("Cache-Tag", "shell")
      }
      if (c.req.header("x-test-no-store")) {
        c.header("Cache-Control", "no-store")
        c.header("Cache-Tag", "shell")
      }
    }
    return c.text("ok")
  })
  app.get("/api/cart/get", (c) => c.text("cart"))
  app.get("/api/private", (c) => {
    c.header("Cache-Control", "no-store")
    return c.text("private")
  })
  app.post("/api/health", (c) => c.text("ok"))
  app.get("/rpc/shop/health", (c) => c.text("ok"))
  return app
}

describe("responseCacheHeaders", () => {
  it("an allow-listed GET with a segment is public and carries the policy tag", () => {
    const headers = responseCacheHeaders({ method: "GET", path: "/api/health", segment: "s" })
    expect(headers["Cache-Control"]).toBe("public, max-age=30, s-maxage=60")
    expect(headers["Cache-Tag"]).toBe("shell")
  })

  it("a missing segment, non-GET, non-/api path or unlisted route is private, no-store", () => {
    expect(responseCacheHeaders({ method: "GET", path: "/api/health" })).toEqual({
      "Cache-Control": "private, no-store",
    })
    expect(responseCacheHeaders({ method: "POST", path: "/api/health", segment: "s" })).toEqual({
      "Cache-Control": "private, no-store",
    })
    expect(responseCacheHeaders({ method: "GET", path: "/rpc/x", segment: "s" })).toEqual({
      "Cache-Control": "private, no-store",
    })
    expect(responseCacheHeaders({ method: "GET", path: "/api/cart/get", segment: "s" })).toEqual({
      "Cache-Control": "private, no-store",
    })
  })
})

describe("cacheHeaders middleware", () => {
  it("marks an anonymous allow-listed GET public", async () => {
    const res = await testApp().request(`http://${HOST}/api/health`)
    expect(res.headers.get("cache-control")).toBe("public, max-age=30, s-maxage=60")
    expect(res.headers.get("cache-tag")).toBe("shell")
  })

  it("never shares a request with a session cookie or token", async () => {
    const app = testApp()
    const cookie = await app.request(`http://${HOST}/api/health`, {
      headers: { cookie: "om_s=abc" },
    })
    expect(cookie.headers.get("cache-control")).toBe("private, no-store")
    const token = await app.request(`http://${HOST}/api/health`, {
      headers: { authorization: "Bearer t" },
    })
    expect(token.headers.get("cache-control")).toBe("private, no-store")
  })

  it("writes no-store for personal, non-GET and non-/api responses", async () => {
    const app = testApp()
    expect((await app.request(`http://${HOST}/api/cart/get`)).headers.get("cache-control")).toBe(
      "private, no-store",
    )
    expect((await app.request(`http://${HOST}/rpc/shop/health`)).headers.get("cache-control")).toBe(
      "private, no-store",
    )
    expect(
      (await app.request(`http://${HOST}/api/health`, { method: "POST" })).headers.get(
        "cache-control",
      ),
    ).toBe("private, no-store")
  })

  it("keeps a Cache-Control the handler already set", async () => {
    const res = await testApp().request(`http://${HOST}/api/private`)
    expect(res.headers.get("cache-control")).toBe("no-store")
  })

  it("forces a Set-Cookie response to private, no-store even when the handler marked it public", async () => {
    const app = testApp()
    const filled = await app.request(`http://${HOST}/api/health`, {
      headers: { "x-test-set-cookie": "1" },
    })
    expect(filled.headers.get("cache-control")).toBe("private, no-store")
    expect(filled.headers.get("cache-tag")).toBeNull()

    const overridden = await app.request(`http://${HOST}/api/health`, {
      headers: { "x-test-set-cookie": "1", "x-test-public": "1" },
    })
    expect(overridden.headers.get("cache-control")).toBe("private, no-store")
    expect(overridden.headers.get("cache-tag")).toBeNull()
    expect(overridden.headers.get("set-cookie")).toContain("om_s=abc")
  })

  it("keeps a stricter Set-Cookie response but still drops the public tag", async () => {
    const res = await testApp().request(`http://${HOST}/api/health`, {
      headers: { "x-test-set-cookie": "1", "x-test-no-store": "1" },
    })
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(res.headers.get("cache-tag")).toBeNull()
  })
})

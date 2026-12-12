import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import type { AppEnv } from "../http/env"
import { BODY_LIMITS, bodyLimitGroup, requestBodyLimit } from "./bodyLimit"

function app() {
  const a = new Hono<AppEnv>()
  a.use("*", async (c, next) => {
    c.set("requestId", "req_test")
    await next()
  })
  a.use("*", requestBodyLimit())
  a.post("*", async (c) => c.json({ size: (await c.req.text()).length }))
  return a
}

function post(path: string, size: number, stream = false) {
  const text = "x".repeat(size)
  const body = stream
    ? new ReadableStream({
        start(ctrl) {
          ctrl.enqueue(new TextEncoder().encode(text))
          ctrl.close()
        },
      })
    : text
  return app().request(`http://shop.test${path}`, {
    method: "POST",
    body,
    headers: stream ? {} : { "content-length": String(size) },
    ...(stream ? { duplex: "half" } : {}),
  } as RequestInit)
}

describe("bodyLimitGroup", () => {
  it.each([
    ["/hooks/payments/iyzico", "hooks"],
    ["/rpc/admin/products/importCsv", "admin"],
    ["/rpc/shop/cart/add", "default"],
    ["/rpc/administrator", "default"],
    ["/api/catalog/products", "default"],
  ])("%s => %s", (path, group) => {
    expect(bodyLimitGroup(path)).toBe(group)
  })
})

describe("requestBodyLimit", () => {
  it.each([
    ["/rpc/shop/cart/add", BODY_LIMITS.default],
    ["/hooks/payments/iyzico", BODY_LIMITS.hooks],
    ["/rpc/admin/products/importCsv", BODY_LIMITS.admin],
  ])("%s passes at the limit and returns 413 above it", async (path, max) => {
    const ok = await post(path, max)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ size: max })
    const big = await post(path, max + 1)
    expect(big.status).toBe(413)
    expect(await big.json()).toEqual({ ok: false, code: "INVALID_INPUT", requestId: "req_test" })
  })

  it("counts streamed bodies without content-length", async () => {
    expect((await post("/rpc/shop/cart/add", 100, true)).status).toBe(200)
    expect((await post("/rpc/shop/cart/add", BODY_LIMITS.default + 1, true)).status).toBe(413)
  })

  it("leaves GET requests alone", async () => {
    const a = app()
    a.get("/api/catalog/products", (c) => c.text("ok"))
    expect((await a.request("http://shop.test/api/catalog/products")).status).toBe(200)
  })
})

import { contract, isProcedure, RpcError } from "@openmers/contract"
import { CartError, TaxError } from "@openmers/core"
import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import { z } from "zod"
import { HOST, harness, setupAndLogin } from "../admin/products/__testing__/harness"
import { agentTools } from "../features/agent/tools/registry"
import { adminRouteMetas, jsonInput, requirePermission } from "./adminRoute"
import type { ApiContext } from "./base"
import { rpcOnError } from "./errors"
import { restApp, rpcAdminRoutes, rpcApp, rpcInvoker, servedByRpcApp } from "./index"

const post = (body: unknown = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

describe("Hono RPC app", () => {
  it("every Admin route goes through requirePermission (closed by default)", () => {
    const adminRoutes = rpcApp.routes.filter((route) => route.path.startsWith("/admin/"))
    expect(adminRoutes.length).toBeGreaterThan(0)
    const open = adminRoutes
      .map((route) => `${route.method} ${route.path}`)
      .filter((key) => !rpcAdminRoutes.has(key))
    expect(open).toEqual([])
    const expected: [string, string, { risk: string; name?: string } | undefined][] = [
      ["menus/set", "pages:write", { risk: "write" }],
      ["redirects/delete", "settings:write", { risk: "destructive" }],
      ["postTags/list", "pages:read", { risk: "read" }],
      ["pages/create", "pages:write", { risk: "write" }],
      ["pages/legalTemplates", "pages:read", { risk: "read" }],
      ["posts/delete", "pages:write", { risk: "destructive" }],
      ["posts/setTags", "pages:write", { risk: "destructive", name: "posts_set_tags" }],
      ["collections/create", "products:write", { risk: "write" }],
      [
        "collections/setProducts",
        "products:write",
        { risk: "destructive", name: "collections_set_products" },
      ],
      [
        "facets/values/setChannels",
        "products:write",
        { risk: "destructive", name: "facets_values_set_channels" },
      ],
      ["shippingMethods/list", "settings:read", { risk: "read" }],
      ["paymentMethods/delete", "settings:write", { risk: "destructive" }],
      ["promotions/list", "promotions:read", { risk: "read" }],
      ["customers/list", "customers:read", { risk: "read" }],
      ["customers/anonymize", "customers:write", { risk: "destructive" }],
      ["media/delete", "media:write", { risk: "destructive" }],
      ["channels/update", "channels:write", { risk: "write" }],
      ["outbox/requeue", "outbox:write", { risk: "destructive" }],
      ["audit/list", "audit:read", { risk: "read" }],
      ["system/status", "audit:read", { risk: "read" }],
      ["admins/assign", "admins:write", undefined],
      ["invites/create", "admins:write", undefined],
      ["apiKeys/list", "apiKeys:read", { risk: "read" }],
      ["apiKeys/create", "apiKeys:write", { risk: "external" }],
      ["apiKeys/revoke", "apiKeys:write", { risk: "destructive" }],
      ["roles/setPermissions", "roles:write", undefined],
      ["notifications/testSend", "settings:write", { risk: "external" }],
      ["tax/categories/list", "products:read", { risk: "read" }],
      ["tax/presets/use", "settings:write", { risk: "money" }],
      ["returns/settings/get", "settings:read", { risk: "read" }],
      ["returns/create", "orders:write", { risk: "write" }],
      ["orders/cancel", "orders:write", { risk: "money" }],
      ["orders/notes/pin", "orders:write", { risk: "write" }],
      ["reports/overview", "reports:read", { risk: "read" }],
      ["reports/export", "reports:read", { risk: "write" }],
      ["stock/levels/adjust", "stock:write", { risk: "write" }],
      ["priceLists/delete", "prices:write", { risk: "destructive" }],
      ["prices/set", "prices:write", { risk: "destructive" }],
      ["fulfillments/create", "orders:write", { risk: "write" }],
      ["documents/get", "orders:read", { risk: "read" }],
      ["payments/refund", "orders:write", { risk: "money" }],
      ["products/list", "products:read", { risk: "read" }],
      ["products/create", "products:write", { risk: "write" }],
      ["products/deleteMany", "products:delete", { risk: "destructive" }],
      ["products/variants/remove", "products:delete", { risk: "destructive" }],
      ["themes/rollback", "themes:write", { risk: "destructive" }],
      ["apps/installPrivate", "apps:write", { risk: "destructive" }],
      ["onboarding/checklist", "settings:read", { risk: "read" }],
      ["me", "session", undefined],
      ["setup/create", "public", undefined],
      ["auth/login", "public", undefined],
      ["auth/acceptInvite", "public", undefined],
      ["agent/status", "session", undefined],
      ["agent/events", "agent:use", undefined],
    ]
    for (const [path, access, agentTool] of expected) {
      const meta = rpcAdminRoutes.get(`POST /admin/${path}`)
      expect(meta, path).toMatchObject(agentTool ? { access, agentTool } : { access })
    }
  })

  it("an Admin route without requirePermission has no access meta", () => {
    const app = new Hono()
      .post("/admin/x/a", requirePermission("x:read"), (c) => c.json({}))
      .post("/admin/x/b", (c) => c.json({}))
    expect([...adminRouteMetas(app).keys()]).toEqual(["POST /admin/x/a"])
    expect(servedByRpcApp(["admin", "menus", "list"])).toBe(true)
    expect(servedByRpcApp(["admin", "products", "list"])).toBe(true)
    expect(servedByRpcApp(["admin", "setup", "create"])).toBe(true)
    expect(servedByRpcApp(["admin", "nope", "list"])).toBe(false)
  })

  it("onError keeps the domain code, message, data and mapped status", async () => {
    const app = new Hono()
      .post("/cart", () => {
        throw new CartError("PERSONALIZATION_INVALID", "required", {
          key: "name",
          reason: "REQUIRED",
        })
      })
      .post("/tax", () => {
        throw new TaxError("NOT_FOUND", "no tax")
      })
      .post("/typed", () => {
        throw new RpcError("CONFLICT", { message: "stale" })
      })
      .post("/crash", () => {
        throw new Error("secret detail")
      })
      .post("/input", jsonInput(z.object({ a: z.string() })), (c) => c.json({}))
      .onError(rpcOnError)
    const cart = await app.request("/cart", post())
    expect(cart.status).toBe(400)
    expect(await cart.json()).toEqual({
      code: "INVALID_INPUT",
      message: "required",
      data: { field: { key: "name", reason: "REQUIRED" } },
    })
    const tax = await app.request("/tax", post())
    expect(tax.status).toBe(404)
    expect(await tax.json()).toEqual({ code: "NOT_FOUND", message: "no tax" })
    expect((await app.request("/typed", post())).status).toBe(409)
    // Not an expected error: rethrown, so the shell's own `onError` logs it and answers a generic 500.
    await expect(async () => app.request("/crash", post())).rejects.toThrow("secret detail")
    const malformed = await app.request("/input", { ...post(), body: "{" })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toMatchObject({ code: "BAD_REQUEST" })
  })
})

describe("Hono RPC mounted in the shell", () => {
  it("serves its own paths and answers the shell's 404 for any other /rpc path", async () => {
    const h = await harness()
    const health = await h.app.request(`http://${HOST}/rpc/shop/health`, post())
    expect(await health.json()).toEqual({ ok: true, channel: "main" })

    // Catalog reads moved to `GET /api/catalog/*`; the old RPC path is gone.
    const info = await h.app.request(`http://${HOST}/rpc/shop/catalog/channelInfo`, post())
    expect(info.status).toBe(404)

    // Unknown: the shell's 404 body, not swallowed by the Hono app.
    const unknown = await h.app.request(`http://${HOST}/rpc/admin/nope/list`, post())
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toMatchObject({ ok: false, code: "NOT_FOUND" })

    // The cacheable read keeps its `/api` path.
    const api = await h.app.request(`http://${HOST}/api/health`)
    expect(api.status).toBe(200)
    expect(await api.json()).toEqual({ ok: true, channel: "main" })
  })

  it("serves every Shop procedure: catalog reads as GET under /api, the rest over /rpc", () => {
    const paths = (node: object, prefix: string[]): string[][] =>
      Object.entries(node).flatMap(([key, value]) =>
        isProcedure(value) ? [[...prefix, key]] : paths(value, [...prefix, key]),
      )
    const gets = new Set(restApp.routes.filter((r) => r.method === "GET").map((r) => r.path))
    const kebab = (name = "") => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    const missing = paths(contract.shop, ["shop"]).filter((path) =>
      path[1] === "catalog" ? !gets.has(`/catalog/${kebab(path[2])}`) : !servedByRpcApp(path),
    )
    expect(missing).toEqual([])
  })

  it("answers a Shop failure with the plain error body and no-store", async () => {
    const h = await harness()
    const me = await h.app.request(`http://${HOST}/rpc/shop/account/me`, post())
    expect(me.status).toBe(401)
    expect(me.headers.get("cache-control")).toBe("no-store")
    expect(await me.json()).toMatchObject({ code: "UNAUTHENTICATED" })
    const bad = await h.app.request(`http://${HOST}/rpc/shop/cart/addLine`, post({ quantity: 0 }))
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({
      code: "BAD_REQUEST",
      data: { issues: expect.any(Array) },
    })
  })
})

describe("agent tools of Hono routes", () => {
  it("lists them once, from the route registry", () => {
    const tools = agentTools(contract.admin, rpcAdminRoutes)
    const menus = tools.filter((tool) => tool.name.startsWith("menus_"))
    expect(menus.map((tool) => tool.name)).toEqual([
      "menus_delete",
      "menus_duplicate",
      "menus_get",
      "menus_list",
      "menus_set",
    ])
    expect(tools).toHaveLength(agentTools(contract.admin).length)
  })

  it("invokes the route in-process with the caller's session and maps errors", async () => {
    const h = await harness()
    let captured: ApiContext | undefined
    h.app.post("/probe", (c) => {
      captured = c.get("apiContext") as ApiContext
      return c.json({})
    })
    const cookie = await setupAndLogin(h)
    await h.app.request(`http://${HOST}/probe`, post())
    const context = { ...captured, reqHeaders: new Headers({ cookie }) } as ApiContext
    const invoke = rpcInvoker(context)

    const items = [{ label: "Home", targetType: "url", target: "/" }]
    const saved = await invoke(["admin", "menus", "set"], { handle: "nav", title: "Nav", items })
    expect(saved).toMatchObject({ ok: true, handle: "nav", version: 0 })

    const invalid = await invoke(["admin", "menus", "get"], { handle: "" }).catch((e) => e)
    expect(invalid).toBeInstanceOf(RpcError)
    expect(invalid).toMatchObject({ code: "BAD_REQUEST", data: { issues: [{ path: ["handle"] }] } })

    const anonymous = rpcInvoker({ ...context, reqHeaders: new Headers() })
    const denied = await anonymous(["admin", "menus", "list"], {}).catch((e) => e)
    expect(denied).toMatchObject({ code: "UNAUTHENTICATED" })
  })
})

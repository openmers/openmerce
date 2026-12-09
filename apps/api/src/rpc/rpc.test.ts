import { contract } from "@openmers/contract"
import { CartError, TaxError } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import { z } from "zod"
import { HOST, harness, setupAndLogin } from "../admin/products/__testing__/harness"
import { agentTools } from "../features/agent/tools/registry"
import type { ApiContext } from "../orpc/base"
import { adminRouteMetas, jsonInput, requirePermission } from "./adminRoute"
import { rpcOnError } from "./errors"
import { rpcAdminRoutes, rpcApp, rpcInvoker, servedByRpcApp } from "./index"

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
    expect(rpcAdminRoutes.get("POST /admin/menus/set")).toMatchObject({
      access: "pages:write",
      agentTool: { risk: "write" },
    })
    expect(rpcAdminRoutes.get("POST /admin/redirects/delete")).toMatchObject({
      access: "settings:write",
      agentTool: { risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/post-tags/list")).toMatchObject({
      access: "pages:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/pages/create")).toMatchObject({
      access: "pages:write",
      agentTool: { risk: "write" },
    })
    expect(rpcAdminRoutes.get("POST /admin/pages/legalTemplates")).toMatchObject({
      access: "pages:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/posts/delete")).toMatchObject({
      access: "pages:write",
      agentTool: { risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/posts/setTags")).toMatchObject({
      access: "pages:write",
      agentTool: { name: "posts_set_tags", risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/collections/create")).toMatchObject({
      access: "products:write",
      agentTool: { risk: "write" },
    })
    expect(rpcAdminRoutes.get("POST /admin/collections/setProducts")).toMatchObject({
      access: "products:write",
      agentTool: { name: "collections_set_products", risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/facets/values/setChannels")).toMatchObject({
      access: "products:write",
      agentTool: { name: "facets_values_set_channels", risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/shippingMethods/list")).toMatchObject({
      access: "settings:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/paymentMethods/delete")).toMatchObject({
      access: "settings:write",
      agentTool: { risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/promotions/list")).toMatchObject({
      access: "promotions:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/customers/list")).toMatchObject({
      access: "customers:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/customers/anonymize")).toMatchObject({
      access: "customers:write",
      agentTool: { risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/media/delete")).toMatchObject({
      access: "media:write",
      agentTool: { risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/channels/update")).toMatchObject({
      access: "channels:write",
      agentTool: { risk: "write" },
    })
    expect(rpcAdminRoutes.get("POST /admin/outbox/requeue")).toMatchObject({
      access: "outbox:write",
      agentTool: { risk: "destructive" },
    })
    expect(rpcAdminRoutes.get("POST /admin/audit/list")).toMatchObject({
      access: "audit:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/system/status")).toMatchObject({
      access: "audit:read",
      agentTool: { risk: "read" },
    })
    expect(rpcAdminRoutes.get("POST /admin/admins/assign")).toMatchObject({
      access: "admins:write",
    })
    expect(rpcAdminRoutes.get("POST /admin/invites/create")).toMatchObject({
      access: "admins:write",
    })
    expect(rpcAdminRoutes.get("POST /admin/roles/setPermissions")).toMatchObject({
      access: "roles:write",
    })
    expect(rpcAdminRoutes.get("POST /admin/notifications/testSend")).toMatchObject({
      access: "settings:write",
      agentTool: { risk: "external" },
    })
  })

  it("an Admin route without requirePermission has no access meta", () => {
    const app = new Hono()
      .post("/admin/x/a", requirePermission("x:read"), (c) => c.json({}))
      .post("/admin/x/b", (c) => c.json({}))
    expect([...adminRouteMetas(app).keys()]).toEqual(["POST /admin/x/a"])
    expect(servedByRpcApp(["admin", "menus", "list"])).toBe(true)
    expect(servedByRpcApp(["admin", "products", "list"])).toBe(false)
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
        throw new ORPCError("CONFLICT", { message: "stale" })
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
  it("serves its own paths and lets every other /rpc path fall through to oRPC", async () => {
    const h = await harness()
    const health = await h.app.request(`http://${HOST}/rpc/shop/health`, post())
    expect(await health.json()).toEqual({ ok: true, channel: "main" })

    // Not registered in the Hono app: the oRPC handler answers with its envelope.
    const info = await h.app.request(`http://${HOST}/rpc/shop/catalog/channelInfo`, post())
    expect(info.status).toBe(200)
    expect(await info.json()).toHaveProperty("json")

    // Unknown to both: the shell's 404 body, not swallowed by the Hono app.
    const unknown = await h.app.request(`http://${HOST}/rpc/admin/nope/list`, post())
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toMatchObject({ ok: false, code: "NOT_FOUND" })

    // The cacheable read keeps its `/api` path.
    const api = await h.app.request(`http://${HOST}/api/health`)
    expect(api.status).toBe(200)
    expect(await api.json()).toEqual({ ok: true, channel: "main" })
  })
})

describe("agent tools of Hono routes", () => {
  it("lists them once, from the route registry", () => {
    const tools = agentTools(contract.admin, rpcAdminRoutes)
    const menus = tools.filter((tool) => tool.name.startsWith("menus_"))
    expect(menus.map((tool) => tool.name)).toEqual([
      "menus_delete",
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
    expect(invalid).toBeInstanceOf(ORPCError)
    expect(invalid).toMatchObject({ code: "BAD_REQUEST", data: { issues: [{ path: ["handle"] }] } })

    const anonymous = rpcInvoker({ ...context, reqHeaders: new Headers() })
    const denied = await anonymous(["admin", "menus", "list"], {}).catch((e) => e)
    expect(denied).toMatchObject({ code: "UNAUTHENTICATED" })
  })
})

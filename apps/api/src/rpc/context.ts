import type { AdminAccess } from "@openmers/contract"
import type { Context } from "hono"
import { createMiddleware } from "hono/factory"
import type { AppEnv } from "../http/env"
import { requirePermission as guardAdmin } from "./adminGuard"
import { type ApiContext, buildRequestCtx, PRIVATE_SHOP } from "./base"
import { loadShopCustomer } from "./customerSession"

/** Hono variables of a migrated RPC route: the shell's request state plus the built request context. */
export type RpcEnv = { Variables: AppEnv["Variables"] & { rpc: ApiContext } }

/** Session cookies renewed while building the context are carried onto the final response. */
function forwardHeaders(c: Context<RpcEnv>, headers: Headers): void {
  for (const cookie of headers.getSetCookie()) c.res.headers.append("set-cookie", cookie)
  for (const [name, value] of headers) if (name !== "set-cookie") c.res.headers.set(name, value)
}

/**
 * Shop surface: optional `om_s` customer, then `Ctx` (`customer` set when the session is valid).
 * Per-person areas (`/rpc/shop/cart/...`) answer `no-store`, errors included.
 */
export const shopContext = createMiddleware<RpcEnv>(async (c, next) => {
  const context = { ...c.var.apiContext, resHeaders: new Headers() }
  const area = c.req.path.split("/").filter(Boolean)[2]
  if (area && PRIVATE_SHOP.has(area)) context.resHeaders.set("cache-control", "no-store")
  const customer = await loadShopCustomer(context)
  const ctx = buildRequestCtx({ ...context, api: "shop" }, customer)
  c.set("rpc", { ...context, ctx, ctxLoaded: true, customer: customer ?? undefined })
  await next()
  forwardHeaders(c, context.resHeaders)
})

/**
 * Admin surface: setup gate, session, actor and the route's access level, through the shared guard
 * (`adminGuard`). The setup gate is keyed by the dotted route path (`menus.list`).
 */
export function adminContext(access: AdminAccess) {
  return createMiddleware<RpcEnv>(async (c, next) => {
    const context = { ...c.var.apiContext, resHeaders: new Headers() }
    const ctx = buildRequestCtx({ ...context, api: "admin" })
    const path = c.req.path.split("/").filter(Boolean).slice(1)
    const guard = await guardAdmin({ context, ctx, path, procedure: { access } })
    c.set("rpc", {
      ...context,
      ctx: { ...ctx, actor: guard.actor },
      ctxLoaded: true,
      admin: guard.admin,
      apiKey: guard.apiKey,
    })
    await next()
    forwardHeaders(c, context.resHeaders)
  })
}

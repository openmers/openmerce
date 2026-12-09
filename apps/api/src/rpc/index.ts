import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { adminsRoutes } from "../admin/admins"
import { auditRoutes } from "../admin/audit"
import { channelsRoutes } from "../admin/channels"
import { collectionsRoutes } from "../admin/collections"
import { customersRoutes } from "../admin/customers"
import { facetsRoutes } from "../admin/facets"
import { invitesRoutes } from "../admin/invites"
import { mediaRoutes } from "../admin/media"
import { menusRoutes } from "../admin/menus"
import { notificationsRoutes } from "../admin/notifications"
import { outboxRoutes } from "../admin/outbox"
import { pagesRoutes } from "../admin/pages"
import { paymentMethodsRoutes } from "../admin/payment-methods"
import { postTagsRoutes } from "../admin/post-tags"
import { postsRoutes } from "../admin/posts"
import { promotionsRoutes } from "../admin/promotions"
import { redirectsRoutes } from "../admin/redirects"
import { rolesRoutes } from "../admin/roles"
import { shippingMethodsRoutes } from "../admin/shipping-methods"
import { systemRoutes } from "../admin/system"
import type { Invoke } from "../features/agent/tools/invoke"
import type { ApiContext } from "../orpc/base"
import { getHealth } from "../shop/health/get"
import { adminRouteMetas } from "./adminRoute"
import { type RpcEnv, shopContext } from "./context"
import { type RpcErrorBody, rpcOnError } from "./errors"

/**
 * Hono RPC app, mounted on `/rpc` before the oRPC handler: a path registered here is served here, any
 * other path falls through to oRPC. Body in and out is plain JSON (the old `input` / output).
 */
export const rpcApp = new Hono<RpcEnv>()
  .post("/shop/health", shopContext, getHealth)
  .route("/admin/admins", adminsRoutes)
  .route("/admin/audit", auditRoutes)
  .route("/admin/channels", channelsRoutes)
  .route("/admin/customers", customersRoutes)
  .route("/admin/invites", invitesRoutes)
  .route("/admin/media", mediaRoutes)
  .route("/admin/menus", menusRoutes)
  .route("/admin/notifications", notificationsRoutes)
  .route("/admin/outbox", outboxRoutes)
  .route("/admin/roles", rolesRoutes)
  .route("/admin/system", systemRoutes)
  .route("/admin/pages", pagesRoutes)
  .route("/admin/posts", postsRoutes)
  .route("/admin/post-tags", postTagsRoutes)
  .route("/admin/redirects", redirectsRoutes)
  .route("/admin/collections", collectionsRoutes)
  .route("/admin/facets", facetsRoutes)
  .route("/admin/shippingMethods", shippingMethodsRoutes)
  .route("/admin/paymentMethods", paymentMethodsRoutes)
  .route("/admin/promotions", promotionsRoutes)
  .onError(rpcOnError)

/** Public cacheable reads, mounted on `/api` before the OpenAPI handler. */
export const restApp = new Hono<RpcEnv>().get("/health", shopContext, getHealth).onError(rpcOnError)

/** Typed `hc` surface of the migrated RPC routes. */
export type RpcApp = typeof rpcApp

/** Access meta of every migrated Admin route, keyed by `POST /admin/...`. */
export const rpcAdminRoutes = adminRouteMetas(rpcApp)

/** Router path (`["admin", "menus", "list"]`) → whether the Hono RPC app serves it. */
export function servedByRpcApp(path: readonly string[]): boolean {
  return rpcAdminRoutes.has(`POST /${path.join("/")}`)
}

/**
 * In-process call of a migrated route with an already-resolved request context (the agent's tool
 * calls). The route's own guard runs again, so the caller's session and permission still apply.
 * Errors come back as `ORPCError`, the shape the agent registry already reads.
 */
export function rpcInvoker(context: ApiContext): Invoke {
  const app = new Hono<RpcEnv>()
    .use(async (c, next) => {
      c.set("apiContext", context)
      c.set("requestId", context.requestId)
      await next()
    })
    .route("/rpc", rpcApp)
  return async (path, input) => {
    const res = await app.request(`http://rpc.local/rpc/${path.join("/")}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input ?? {}),
    })
    const body = (await res.json()) as unknown
    if (res.ok) return body
    const failure = body as Partial<RpcErrorBody>
    throw new ORPCError(failure.code ?? "INTERNAL", {
      message: failure.message,
      data: failure.data,
    })
  }
}

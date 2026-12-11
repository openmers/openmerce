import { contract, RpcError } from "@openmers/contract"
import {
  getGuestOrder,
  getOrder,
  listReturns,
  type ReturnCtx,
  type ReturnSummary,
  requestReturn,
  resolveReturnSettings,
} from "@openmers/core"
import { Hono } from "hono"
import type { ApiContext } from "../../rpc/base"
import { type RpcEnv, shopContext } from "../../rpc/context"
import {
  type IdempotencyScope,
  requireIdempotencyKey,
  withIdempotency,
} from "../../rpc/idempotency"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { requireCustomer } from "../account/requireCustomer"

const shape = contract.shop.returns
const listOut = shopOutput(shape.list)

function summary({ publicId, orderPublicId, ...rest }: ReturnSummary) {
  return { id: publicId, orderId: orderPublicId, ...rest }
}

type OrderRef = { orderId: string } | { token: string; orderId?: string }

type Owner = { orderPublicId: string; customerId?: number }

/**
 * The order the caller may act on. A guest token resolves to its own order in this channel only;
 * an unknown, revoked or other-channel token, or another order id beside it, is 404 like another
 * customer's order.
 */
async function ownerOf(context: ApiContext, ref: OrderRef): Promise<Owner> {
  const channelId = context.ctx.channel.id
  if ("token" in ref) {
    const order = await getGuestOrder(context.platform, { token: ref.token, channelId })
    if (!order || (ref.orderId !== undefined && ref.orderId !== order.publicId)) {
      throw new RpcError("NOT_FOUND")
    }
    return { orderPublicId: order.publicId }
  }
  const customerId = requireCustomer(context).id
  const order = await getOrder(context.platform, {
    orderPublicId: ref.orderId,
    channelId,
    customerId,
  })
  if (!order) throw new RpcError("NOT_FOUND")
  return { orderPublicId: order.publicId, customerId }
}

/** Customer keys are per customer; guest keys are scoped to the order, never to the raw token. */
function scopeOf(owner: Owner, key: string): IdempotencyScope {
  return owner.customerId === undefined
    ? { actorType: "anonymous", actorId: 0, key: `${owner.orderPublicId}:${key}` }
    : { actorType: "customer", actorId: owner.customerId, key }
}

/**
 * Shop returns (`/rpc/shop/returns/*`). Same order access as `shop.orders`: the customer filter makes
 * another customer's order 404, a guest sends its `otk_…` token instead of the order id. `request`
 * needs an `Idempotency-Key`; `settings` is storefront-safe (admin-only flags stay out).
 */
export const returnsRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/request", shopInput(shape.request), async (c) => {
    const context = c.var.rpc
    const { lines, kind, reason, ...ref } = c.req.valid("json")
    const key = requireIdempotencyKey(context)
    const owner = await ownerOf(context, ref)
    // The stored request hash covers the resolved order, never the token.
    const body = { orderId: owner.orderPublicId, lines, kind, reason }
    const result = await withIdempotency(context, scopeOf(owner, key), body, async () => {
      const ctx: ReturnCtx = {
        platform: context.ctx.platform,
        now: context.ctx.now,
        actor: context.ctx.actor,
        requestId: context.ctx.requestId,
        channelId: context.ctx.channel.id,
      }
      const created = await requestReturn(ctx, {
        orderPublicId: owner.orderPublicId,
        ...(owner.customerId === undefined ? { guest: true } : { customerId: owner.customerId }),
        lines: lines.map((line) => ({
          orderLinePublicId: line.orderLineId,
          quantity: line.quantity,
        })),
        kind,
        reason,
        noticeChannel: "form",
      })
      return { id: created.publicId }
    })
    return c.json(result, 200)
  })
  .post("/list", shopInput(shape.list), async (c) => {
    const context = c.var.rpc
    const { orderPublicId } = await ownerOf(context, c.req.valid("json"))
    const page = await listReturns(
      { platform: context.platform, channelId: context.ctx.channel.id },
      { orderPublicId },
    )
    return c.json(listOut({ items: page.items.map(summary) }), 200)
  })
  .post("/settings", async (c) => {
    const { maxDays, description, customerCanRequest } = await resolveReturnSettings(
      c.var.rpc.platform.db,
      c.var.rpc.ctx.channel.id,
    )
    return c.json({ maxDays, description, customerCanRequest }, 200)
  })

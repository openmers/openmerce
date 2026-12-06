import { exchangeHandoff, issueHandoff } from "@openmers/core"
import { carts, customers } from "@openmers/db"
import { ORPCError } from "@orpc/server"
import { and, eq } from "drizzle-orm"
import { CART_COOKIE, readCookie } from "../../auth/cartToken"
import { startCustomerSession } from "../../auth/customerSession"
import { base } from "../../orpc/base"

/**
 * `shop.checkout.handoff.issue`: public, but the signed `om_c` cart cookie must name a usable cart
 * of a signed-in customer; the core code is bound to that customer (`auth_handoffs.user_id`).
 */
export const issue = base.shop.checkout.handoff.issue.handler(async ({ context }) => {
  const raw = readCookie(context.reqHeaders, CART_COOKIE)
  const cartPublicId = raw ? await context.cartSigner.verify(raw) : null
  if (!cartPublicId) throw new ORPCError("INVALID_INPUT", { message: "no cart" })

  const [row] = await context.platform.db
    .select({ userId: customers.userId })
    .from(carts)
    .innerJoin(customers, eq(customers.id, carts.customerId))
    .where(
      and(
        eq(carts.publicId, cartPublicId),
        eq(carts.channelId, context.ctx.channel.id),
        eq(carts.status, "active"),
        eq(customers.state, "active"),
      ),
    )
    .limit(1)
  if (!row?.userId) throw new ORPCError("INVALID_INPUT", { message: "no cart" })

  const { token, expiresAt } = await issueHandoff(
    context.ctx.platform,
    { userId: row.userId },
    context.ctx.now,
  )
  return { code: token, expiresAt }
})

/**
 * `shop.checkout.handoff.redeem`: single use through the core conditional update. The code becomes
 * the WebView's `om_s` session; unknown, expired and used codes get the same error.
 */
export const redeem = base.shop.checkout.handoff.redeem.handler(async ({ input, context }) => {
  const result = await exchangeHandoff(context.ctx.platform, input.code, context.ctx.now)
  if (!result.ok) throw new ORPCError("INVALID_INPUT", { message: "invalid or expired code" })

  const started = await startCustomerSession(
    context.customerAuth,
    result.userId,
    context.https,
    context.resHeaders,
  )
  if (!started) throw new ORPCError("INVALID_INPUT", { message: "invalid or expired code" })
  return { ok: true as const }
})

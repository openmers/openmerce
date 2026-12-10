import { contract } from "@openmers/contract"
import { consumePasswordResetToken, requestPasswordReset } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { isAPIError } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { Hono } from "hono"
import { forwardSetCookies } from "../../auth/cookies"
import { setCredentialPassword } from "../../auth/password"
import type { RpcEnv } from "../../rpc/context"
import { shopInput } from "../../rpc/shopRoute"

// Thin Better Auth wrappers; rate limiting is the Hono `login` bucket (`/auth/` path). The reset paths
// carry `/auth/` too, so they share that bucket; no extra per-account counter exists yet.

const auth = contract.shop.account.auth
const ok = { ok: true as const }

/** Storefront reset page; only the configured origin is used, never a request header. */
function resetUrl(publicUrl: string): string {
  return `${publicUrl.replace(/\/+$/, "")}/account/reset`
}

/**
 * Shop account auth (`/rpc/shop/account/auth/*`).
 * - `signUp`: always `ok` (Better Auth answers an existing email generically); the mail is an outbox row.
 * - `signIn`: wrong password, unknown email and unverified account all get the same `UNAUTHENTICATED`.
 * - `requestPasswordReset`: always `ok`; a missing account writes nothing (no enumeration).
 * - `confirmPasswordReset`: the core token is single use; the new password goes through Better Auth.
 */
export const authRoutes = new Hono<RpcEnv>()
  .post("/signUp", shopInput(auth.signUp), async (c) => {
    const input = c.req.valid("json")
    try {
      await c.var.rpc.customerAuth.api.signUpEmail({
        body: { email: input.email, password: input.password, name: input.name ?? "" },
        headers: c.var.rpc.reqHeaders,
      })
    } catch (error) {
      if (isAPIError(error)) throw new ORPCError("INVALID_INPUT")
      throw error
    }
    return c.json(ok, 200)
  })
  .post("/verifyEmail", shopInput(auth.verifyEmail), async (c) => {
    try {
      await c.var.rpc.customerAuth.api.verifyEmail({
        query: { token: c.req.valid("json").token },
        headers: c.var.rpc.reqHeaders,
      })
    } catch (error) {
      if (isAPIError(error)) throw new ORPCError("INVALID_INPUT")
      throw error
    }
    return c.json(ok, 200)
  })
  .post("/signIn", shopInput(auth.signIn), async (c) => {
    const input = c.req.valid("json")
    const context = c.var.rpc
    let headers: Headers
    try {
      ;({ headers } = await context.customerAuth.api.signInEmail({
        body: { email: input.email, password: input.password },
        headers: context.reqHeaders,
        returnHeaders: true,
      }))
    } catch (error) {
      if (isAPIError(error)) throw new ORPCError("UNAUTHENTICATED")
      throw error
    }
    forwardSetCookies(headers, context.resHeaders, context.https)
    return c.json(ok, 200)
  })
  .post("/signOut", async (c) => {
    const context = c.var.rpc
    try {
      const { headers } = await context.customerAuth.api.signOut({
        headers: context.reqHeaders,
        returnHeaders: true,
      })
      forwardSetCookies(headers, context.resHeaders, context.https)
    } catch (error) {
      if (!isAPIError(error)) throw error
    }
    return c.json(ok, 200)
  })
  .post("/requestPasswordReset", shopInput(auth.requestPasswordReset), async (c) => {
    const context = c.var.rpc
    await requestPasswordReset(
      context.ctx.platform,
      {
        email: c.req.valid("json").email,
        requestId: context.ctx.requestId,
        ...(context.publicUrl ? { resetUrl: resetUrl(context.publicUrl) } : {}),
      },
      context.ctx.now,
    )
    return c.json(ok, 200)
  })
  .post("/confirmPasswordReset", shopInput(auth.confirmPasswordReset), async (c) => {
    const input = c.req.valid("json")
    const context = c.var.rpc
    const result = await consumePasswordResetToken(
      context.ctx.platform,
      input.token,
      context.ctx.now,
    )
    if (!result.ok) throw new ORPCError("INVALID_INPUT", { message: "invalid or expired token" })

    await setCredentialPassword(
      context.customerAuth,
      String(result.userId),
      await hashPassword(input.password),
    )
    // A password change ends every other session; the WebView can sign in again with the new one.
    const authContext = await context.customerAuth.$context
    await authContext.internalAdapter.deleteUserSessions(String(result.userId))
    return c.json(ok, 200)
  })

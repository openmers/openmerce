import { consumePasswordResetToken, requestPasswordReset } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { hashPassword } from "better-auth/crypto"
import { setCredentialPassword } from "../../auth/password"
import { base } from "../../orpc/base"

// Customer password reset (08-kimlik-dogrulama §2). Both paths carry `/auth/`, so the existing Hono
// `rateLimit` middleware puts them in the `login` bucket; no extra per-account counter exists yet.

/** Storefront reset page; only the configured origin is used, never a request header. */
function resetUrl(publicUrl: string): string {
  return `${publicUrl.replace(/\/+$/, "")}/account/reset`
}

/** Always `{ ok: true }`: a missing account writes nothing and returns the same body (no enumeration). */
export const requestReset = base.shop.account.auth.requestPasswordReset.handler(
  async ({ input, context }) => {
    await requestPasswordReset(
      context.ctx.platform,
      {
        email: input.email,
        requestId: context.ctx.requestId,
        ...(context.publicUrl ? { resetUrl: resetUrl(context.publicUrl) } : {}),
      },
      context.ctx.now,
    )
    return { ok: true as const }
  },
)

/** The core token is single use; on success the new password is written through Better Auth. */
export const confirmReset = base.shop.account.auth.confirmPasswordReset.handler(
  async ({ input, context }) => {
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
    const auth = await context.customerAuth.$context
    await auth.internalAdapter.deleteUserSessions(String(result.userId))
    return { ok: true as const }
  },
)

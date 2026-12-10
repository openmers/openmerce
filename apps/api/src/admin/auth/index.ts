import { contract, RpcError } from "@openmers/contract"
import {
  acceptAdminInvite,
  auditStatement,
  bumpAdminSessionVersion,
  consumeAdminPasswordReset,
  requestAdminPasswordReset,
} from "@openmers/core"
import { adminUsers } from "@openmers/db"
import { isAPIError } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { type Context, Hono } from "hono"
import { forwardSetCookies } from "../../auth/cookies"
import { setCredentialPassword } from "../../auth/password"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const login = fromContract(contract.admin.auth.login)
const logout = guardOf(contract.admin.auth.logout)
const acceptInvite = fromContract(contract.admin.auth.acceptInvite)
const changePassword = fromContract(contract.admin.auth.changePassword)
const requestReset = fromContract(contract.admin.auth.requestPasswordReset)
const resetPassword = fromContract(contract.admin.auth.resetPassword)

/** Admin SPA reset page; only the configured origin is used, never a request header. */
function resetUrl(publicUrl: string): string {
  return `${publicUrl.replace(/\/+$/, "")}/admin/reset-password`
}

/** Better Auth's `Set-Cookie` headers onto the response (`Secure` added on HTTPS, see `forwardSetCookies`). */
function setCookies(c: Context<RpcEnv>, from: Headers): void {
  const out = new Headers()
  forwardSetCookies(from, out, c.var.rpc.https)
  for (const cookie of out.getSetCookie()) c.header("set-cookie", cookie, { append: true })
}

/**
 * Admin auth (`/rpc/admin/auth/*`, public; rate limited as the `login` bucket by path).
 * - `login`: Better Auth `signInEmail`. Wrong password, unknown email and a suspended account all get the
 *   same `UNAUTHENTICATED` (Better Auth hashes a password for unknown accounts too: same timing).
 * - `logout`: deletes the session row and clears `om_a`; `ok` even without a session.
 * - `acceptInvite`: the core token marks the invite accepted, then the first password is set through
 *   Better Auth and the admin becomes `active`. Unknown, expired and used tokens get the same error.
 * - `changePassword` (session only): Better Auth checks the current password, deletes every session of
 *   the admin and sets a fresh cookie for the caller; then an audit row (no secrets).
 * - `requestPasswordReset`: always `ok`; core writes the token and outbox mail only for an active admin.
 * - `resetPassword`: the core token proves the reset, the password is set through Better Auth and the
 *   session version bump ends every open session, with an audit row in the same batch.
 */
export const authRoutes = new Hono<RpcEnv>()
  .post("/login", login.guard, login.input, async (c) => {
    const input = c.req.valid("json")
    let headers: Headers
    try {
      ;({ headers } = await c.var.rpc.adminAuth.api.signInEmail({
        body: { email: input.email, password: input.password },
        headers: c.var.rpc.reqHeaders,
        returnHeaders: true,
      }))
    } catch (error) {
      if (isAPIError(error)) throw new RpcError("UNAUTHENTICATED")
      throw error
    }
    setCookies(c, headers)
    return c.json({ ok: true as const }, 200)
  })
  .post("/logout", logout, async (c) => {
    try {
      const { headers } = await c.var.rpc.adminAuth.api.signOut({
        headers: c.var.rpc.reqHeaders,
        returnHeaders: true,
      })
      setCookies(c, headers)
    } catch (error) {
      if (!isAPIError(error)) throw error
    }
    return c.json({ ok: true as const }, 200)
  })
  .post("/acceptInvite", acceptInvite.guard, acceptInvite.input, async (c) => {
    const input = c.req.valid("json")
    const { platform, now, requestId } = c.var.rpc.ctx
    const result = await acceptAdminInvite(platform, input.token, now)
    if (!result.ok) throw new RpcError("INVALID_INPUT", { message: "invalid or expired invite" })

    await setCredentialPassword(
      c.var.rpc.adminAuth,
      String(result.adminUserId),
      await hashPassword(input.password),
    )
    // Core has no "activate admin" command: the status write lives here.
    await platform.atomic([
      platform.db
        .update(adminUsers)
        .set({ status: "active", emailVerified: true, updatedAt: new Date(now) })
        .where(eq(adminUsers.id, result.adminUserId))
        .toSQL(),
      auditStatement(
        platform.db,
        {
          actor: { type: "system" },
          action: "admins:accept_invite",
          entityType: "admin_user",
          entityPublicId: result.adminPublicId,
          requestId,
        },
        now,
      ),
    ])
    return c.json({ ok: true as const }, 200)
  })
  .post("/changePassword", changePassword.guard, changePassword.input, async (c) => {
    const input = c.req.valid("json")
    const { platform, now, requestId, channel } = c.var.rpc.ctx
    let headers: Headers
    try {
      ;({ headers } = await c.var.rpc.adminAuth.api.changePassword({
        body: {
          currentPassword: input.currentPassword,
          newPassword: input.newPassword,
          revokeOtherSessions: true,
        },
        headers: c.var.rpc.reqHeaders,
        returnHeaders: true,
      }))
    } catch (error) {
      if (isAPIError(error)) {
        throw new RpcError("INVALID_INPUT", { message: "current password is incorrect" })
      }
      throw error
    }
    setCookies(c, headers)
    await platform.atomic([
      auditStatement(
        platform.db,
        {
          actor: { type: "admin", id: c.var.rpc.admin?.id },
          action: "admins:change_password",
          entityType: "admin_user",
          entityPublicId: c.var.rpc.admin?.publicId,
          channelId: channel.id,
          requestId,
        },
        now,
      ),
    ])
    return c.json({ ok: true as const }, 200)
  })
  .post("/requestPasswordReset", requestReset.guard, requestReset.input, async (c) => {
    const input = c.req.valid("json")
    const { platform, now, requestId } = c.var.rpc.ctx
    await requestAdminPasswordReset(
      platform,
      {
        email: input.email,
        requestId,
        ...(c.var.rpc.publicUrl ? { resetUrl: resetUrl(c.var.rpc.publicUrl) } : {}),
      },
      now,
    )
    return c.json({ ok: true as const }, 200)
  })
  .post("/resetPassword", resetPassword.guard, resetPassword.input, async (c) => {
    const input = c.req.valid("json")
    const { platform, now, requestId } = c.var.rpc.ctx
    const result = await consumeAdminPasswordReset(platform, input.token, now)
    if (!result.ok)
      throw new RpcError("INVALID_INPUT", { message: "invalid or expired reset link" })

    await setCredentialPassword(
      c.var.rpc.adminAuth,
      String(result.adminUserId),
      await hashPassword(input.password),
    )
    await platform.atomic([
      bumpAdminSessionVersion(platform.db, { adminId: result.adminUserId }, now),
      auditStatement(
        platform.db,
        {
          actor: { type: "system" },
          action: "admins:reset_password",
          entityType: "admin_user",
          entityPublicId: result.adminPublicId,
          requestId,
        },
        now,
      ),
    ])
    return c.json({ ok: true as const }, 200)
  })

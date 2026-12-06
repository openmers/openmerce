import { acceptAdminInvite, auditStatement } from "@openmers/core"
import { adminUsers } from "@openmers/db"
import { ORPCError } from "@orpc/server"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { setCredentialPassword } from "../../auth/password"
import { base } from "../../orpc/base"

/**
 * `admin.auth.acceptInvite` (public): the core token marks the invite accepted; this route then sets
 * the first password through Better Auth and moves the admin to `active`. Unknown, expired and used
 * tokens all get the same error. Core has no "activate admin" command: the status write lives here.
 */
export const acceptInvite = base.admin.auth.acceptInvite.handler(async ({ input, context }) => {
  const { platform } = context.ctx
  const result = await acceptAdminInvite(platform, input.token, context.ctx.now)
  if (!result.ok) throw new ORPCError("INVALID_INPUT", { message: "invalid or expired invite" })

  await setCredentialPassword(
    context.adminAuth,
    String(result.adminUserId),
    await hashPassword(input.password),
  )

  const now = context.ctx.now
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
        requestId: context.ctx.requestId,
      },
      now,
    ),
  ])
  return { ok: true as const }
})

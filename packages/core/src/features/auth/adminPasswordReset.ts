import { adminInvites, adminUsers, outbox, PUBLIC_ID_PREFIXES } from "@openmers/db"
import { and, eq, gt, isNull, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { hashToken, newPublicId } from "../ids"
import { createInviteToken } from "./invites"

/** Outbox event the mailer consumes; no mail is sent inside the request. */
export const ADMIN_PASSWORD_RESET_EMAIL_EVENT = "admin.password_reset"

/** Short lived by design (`08-kimlik-dogrulama` §2). */
export const ADMIN_PASSWORD_RESET_TTL_MS = 60 * 60 * 1000

/** Per-email request budget: at most three reset mails per rolling hour (SIRA 160). */
export const ADMIN_PASSWORD_RESET_WINDOW_MS = 60 * 60 * 1000
export const ADMIN_PASSWORD_RESET_MAX_PER_WINDOW = 3

export type RequestAdminPasswordResetInput = {
  email: string
  /** Public reset page; `#token=` is appended in the outbox payload. */
  resetUrl?: string
  requestId?: string
}

export type ConsumeAdminPasswordResetResult =
  | { ok: true; adminUserId: number; adminPublicId: string }
  | { ok: false; code: "INVALID_OR_EXPIRED" }

/**
 * Starts an admin password reset. The one-time secret lives in `admin_invites` (same digest-only,
 * conditional-write storage): reset rows belong to `active` admins and invite rows to `invited`
 * ones, and each consumer checks that status, so one kind can never be redeemed as the other.
 * Unknown, invited and suspended accounts write nothing and get the same result; the token is
 * generated and hashed before the lookup either way. An active admin that already received the hourly
 * budget (three reset rows in the last hour) also gets that neutral result, with no new token or mail.
 */
export async function requestAdminPasswordReset(
  p: Pick<Platform, "db" | "atomic">,
  input: RequestAdminPasswordResetInput,
  now: number,
): Promise<{ ok: true }> {
  const email = input.email.trim().toLowerCase()
  const { token, tokenHash, expiresAt } = await createInviteToken(now, ADMIN_PASSWORD_RESET_TTL_MS)

  const [admin] = await p.db
    .select({ id: adminUsers.id, publicId: adminUsers.publicId, name: adminUsers.name })
    .from(adminUsers)
    .where(and(eq(adminUsers.email, email), eq(adminUsers.status, "active")))
    .limit(1)
  if (!admin) return { ok: true }

  // Reset rows are the short-lived family in `admin_invites`; count them even when retired so the
  // budget reflects every mail already sent for this admin in the window (accepted or not).
  const [recent] = await p.db
    .select({ sent: sql<number>`count(*)` })
    .from(adminInvites)
    .where(
      and(
        eq(adminInvites.adminUserId, admin.id),
        gt(adminInvites.createdAt, now - ADMIN_PASSWORD_RESET_WINDOW_MS),
        sql`${adminInvites.expiresAt} - ${adminInvites.createdAt} <= ${ADMIN_PASSWORD_RESET_TTL_MS}`,
      ),
    )
  if (recent && recent.sent >= ADMIN_PASSWORD_RESET_MAX_PER_WINDOW) return { ok: true }

  const payload: Record<string, unknown> = {
    adminPublicId: admin.publicId,
    email,
    name: admin.name,
    token,
  }
  if (input.resetUrl) {
    const url = new URL(input.resetUrl)
    // Fragment, not query: browsers never send it, so no access or proxy log records the token.
    url.hash = new URLSearchParams({ token }).toString()
    payload.url = url.toString()
  }

  await p.atomic([
    // One live reset link per admin: a new request makes the previous ones unusable.
    p.db
      .update(adminInvites)
      .set({ acceptedAt: now })
      .where(and(eq(adminInvites.adminUserId, admin.id), isNull(adminInvites.acceptedAt)))
      .toSQL(),
    p.db
      .insert(adminInvites)
      .values({ adminUserId: admin.id, tokenHash, expiresAt, createdAt: now })
      .toSQL(),
    p.db
      .insert(outbox)
      .values({
        publicId: newPublicId(PUBLIC_ID_PREFIXES.outbox),
        kind: "notify",
        event: ADMIN_PASSWORD_RESET_EMAIL_EVENT,
        payload,
        status: "pending",
        attempts: 0,
        // same priority as other `notify` rows (`features/outbox/types.ts`)
        priority: 0,
        nextAttemptAt: now,
        requestId: input.requestId,
        createdAt: now,
        updatedAt: now,
      })
      .toSQL(),
  ])
  return { ok: true }
}

/**
 * Redeems a reset token with a conditional `UPDATE ... WHERE accepted_at IS NULL` (the row count
 * decides the winner). The admin must still be `active`, and the row must carry the short reset
 * lifetime, so a seven-day invite row is never accepted here. The caller sets the password and
 * revokes the sessions; unknown, expired and used tokens return the same result.
 */
export async function consumeAdminPasswordReset(
  p: Pick<Platform, "db" | "atomic">,
  token: string,
  now: number,
): Promise<ConsumeAdminPasswordResetResult> {
  const tokenHash = await hashToken(token)
  const [affected] = await p.atomic([
    p.db
      .update(adminInvites)
      .set({ acceptedAt: now })
      .where(
        and(
          eq(adminInvites.tokenHash, tokenHash),
          isNull(adminInvites.acceptedAt),
          gt(adminInvites.expiresAt, now),
          sql`${adminInvites.expiresAt} - ${adminInvites.createdAt} <= ${ADMIN_PASSWORD_RESET_TTL_MS}`,
          sql`EXISTS (SELECT 1 FROM admin_users WHERE admin_users.id = ${adminInvites.adminUserId} AND admin_users.status = 'active')`,
        ),
      )
      .toSQL(),
  ])
  if (affected !== 1) return { ok: false, code: "INVALID_OR_EXPIRED" }

  const [row] = await p.db
    .select({ adminUserId: adminInvites.adminUserId, adminPublicId: adminUsers.publicId })
    .from(adminInvites)
    .innerJoin(adminUsers, eq(adminUsers.id, adminInvites.adminUserId))
    .where(eq(adminInvites.tokenHash, tokenHash))
    .limit(1)
  return row ? { ok: true, ...row } : { ok: false, code: "INVALID_OR_EXPIRED" }
}

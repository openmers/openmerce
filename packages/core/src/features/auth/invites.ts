import {
  adminInvites,
  adminRoleAssignments,
  adminUsers,
  outbox,
  PUBLIC_ID_PREFIXES,
} from "@openmers/db"
import { and, eq, gt, isNull, sql } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../platform"
import { generateToken, hashToken, newPublicId } from "../ids"
import type { ResolvedGrant } from "./admin/types"

/** One-time secret family; the plain token is shown once and only its digest is stored. */
export const ADMIN_INVITE_TOKEN_PREFIX = "otk_"

/** Outbox event the mailer consumes; no mail is sent inside the request. */
export const ADMIN_INVITE_EMAIL_EVENT = "admin.invite"

/** Company invites reuse the helpers below with their own seven day TTL (item 38). */
export const ADMIN_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export type InviteToken = { token: string; tokenHash: string; expiresAt: number }

/** Generates one invite secret; only `tokenHash` may be persisted, never `token`. */
export async function createInviteToken(
  now: number,
  ttlMs: number = ADMIN_INVITE_TTL_MS,
): Promise<InviteToken> {
  const token = generateToken(ADMIN_INVITE_TOKEN_PREFIX)
  return { token, tokenHash: await hashToken(token), expiresAt: now + ttlMs }
}

export type CreateAdminInviteInput = {
  email: string
  /** Display name of the invited admin; the e-mail local part when omitted. */
  name?: string
  /** Public page that sets the first password; `#token=` is appended in the outbox payload. */
  inviteUrl?: string
  ttlMs?: number
  requestId?: string
  /**
   * Role assignments written with the invite (escalation already checked by `resolveGrants`); the
   * invited row cannot sign in, so they take effect when the invite is accepted.
   */
  assignments?: readonly ResolvedGrant[]
}

/** An existing active or suspended admin is never re-invited into an `invited` row. */
export type CreateAdminInviteResult =
  | { ok: true; adminPublicId: string }
  | { ok: false; code: "ALREADY_ADMIN" }

export type AcceptAdminInviteResult =
  | { ok: true; adminUserId: number; adminPublicId: string; email: string; name: string }
  | { ok: false; code: "INVALID_OR_EXPIRED" }

type InviteEmail = {
  adminPublicId: string
  email: string
  name: string
  token: string
  inviteUrl?: string
  requestId?: string
}

function emailStatement(db: Db, mail: InviteEmail, now: number): AtomicStatement {
  const payload: Record<string, unknown> = {
    adminPublicId: mail.adminPublicId,
    email: mail.email,
    name: mail.name,
    token: mail.token,
  }
  if (mail.inviteUrl) {
    const url = new URL(mail.inviteUrl)
    // Fragment, not query: browsers never send it, so no access or proxy log records the token.
    url.hash = new URLSearchParams({ token: mail.token }).toString()
    payload.url = url.toString()
  }
  return db
    .insert(outbox)
    .values({
      publicId: newPublicId(PUBLIC_ID_PREFIXES.outbox),
      kind: "notify",
      event: ADMIN_INVITE_EMAIL_EVENT,
      payload,
      status: "pending",
      attempts: 0,
      // same priority as other `notify` rows (`features/outbox/types.ts`)
      priority: 0,
      nextAttemptAt: now,
      requestId: mail.requestId,
      createdAt: now,
      updatedAt: now,
    })
    .toSQL()
}

/**
 * Creates a single-use admin invite (`08-kimlik-dogrulama` §4): the admin row is created with
 * `status = 'invited'`, a new invite retires the previous unused one, the digest is inserted and one
 * `notify` row is written to the outbox. The plain token never appears in a log or a result.
 */
export async function createAdminInvite(
  p: Pick<Platform, "db" | "atomic">,
  input: CreateAdminInviteInput,
  now: number,
): Promise<CreateAdminInviteResult> {
  const email = input.email.trim().toLowerCase()
  const name = input.name?.trim() || email.split("@")[0] || "Admin"
  const { token, tokenHash, expiresAt } = await createInviteToken(now, input.ttlMs)

  const [existing] = await p.db
    .select({ id: adminUsers.id, publicId: adminUsers.publicId, status: adminUsers.status })
    .from(adminUsers)
    .where(eq(adminUsers.email, email))
    .limit(1)
  if (existing && existing.status !== "invited") return { ok: false, code: "ALREADY_ADMIN" }

  const adminPublicId = existing?.publicId ?? newPublicId(PUBLIC_ID_PREFIXES.admin_users)
  // The invite row is written in the same statement batch as the admin row, so the id is a
  // sub-select in that case; an existing invited row already has one.
  const adminIdSql = sql`(SELECT ${adminUsers.id} FROM ${adminUsers} WHERE ${adminUsers.email} = ${email})`

  const statements: AtomicStatement[] = []
  if (!existing) {
    statements.push(
      p.db
        .insert(adminUsers)
        .values({
          publicId: adminPublicId,
          name,
          email,
          status: "invited",
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })
        .toSQL(),
    )
  } else {
    statements.push(
      p.db
        .update(adminInvites)
        .set({ acceptedAt: now })
        .where(and(eq(adminInvites.adminUserId, existing.id), isNull(adminInvites.acceptedAt)))
        .toSQL(),
    )
  }
  for (const grant of input.assignments ?? []) {
    statements.push(
      p.db
        .insert(adminRoleAssignments)
        .values({ adminUserId: adminIdSql, ...grant, createdAt: now })
        .onConflictDoNothing()
        .toSQL(),
    )
  }
  statements.push(
    p.db
      .insert(adminInvites)
      .values({ adminUserId: adminIdSql, tokenHash, expiresAt, createdAt: now })
      .toSQL(),
    emailStatement(
      p.db,
      {
        adminPublicId,
        email,
        name,
        token,
        inviteUrl: input.inviteUrl,
        requestId: input.requestId,
      },
      now,
    ),
  )
  await p.atomic(statements)
  return { ok: true, adminPublicId }
}

/**
 * Accepts an invite with a conditional `UPDATE ... WHERE accepted_at IS NULL AND expires_at > now`
 * (and the admin still `invited`); the row count decides the winner, so two concurrent accepts
 * cannot both succeed. Unknown, expired and already used tokens return the same result. The caller
 * then sets the password through Better Auth; this function only proves the invite.
 */
export async function acceptAdminInvite(
  p: Pick<Platform, "db" | "atomic">,
  token: string,
  now: number,
): Promise<AcceptAdminInviteResult> {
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
          sql`EXISTS (SELECT 1 FROM admin_users WHERE admin_users.id = ${adminInvites.adminUserId} AND admin_users.status = 'invited')`,
        ),
      )
      .toSQL(),
  ])
  if (affected !== 1) return { ok: false, code: "INVALID_OR_EXPIRED" }

  const [row] = await p.db
    .select({
      adminUserId: adminInvites.adminUserId,
      adminPublicId: adminUsers.publicId,
      email: adminUsers.email,
      name: adminUsers.name,
    })
    .from(adminInvites)
    .innerJoin(adminUsers, eq(adminUsers.id, adminInvites.adminUserId))
    .where(eq(adminInvites.tokenHash, tokenHash))
    .limit(1)
  return row ? { ok: true, ...row } : { ok: false, code: "INVALID_OR_EXPIRED" }
}

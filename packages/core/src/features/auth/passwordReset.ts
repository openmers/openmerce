import { outbox, passwordResetTokens, users } from "@openmers/db"
import { and, eq, gt, isNull } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../platform"
import { generateToken, hashToken, newPublicId } from "../ids"

/** Same token family as the other one-time secrets; only the digest is ever stored. */
export const PASSWORD_RESET_TOKEN_PREFIX = "otk_"

/** Outbox event the mailer consumes; no mail is sent inside the request. */
export const PASSWORD_RESET_EMAIL_EVENT = "customer.password_reset"

/** Short lived by design (`08-kimlik-dogrulama` §2). */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000

export type RequestPasswordResetInput = {
  email: string
  /**
   * Public reset page. When set, `?token=` is appended and written to the outbox payload, so the
   * mailer needs nothing but the row. The plain token never leaves through the function result.
   */
  resetUrl?: string
  ttlMs?: number
  requestId?: string
}

/** The same value is returned for an existing and a missing account (no user enumeration). */
export type RequestPasswordResetResult = { ok: true }

export type ConsumePasswordResetResult =
  | { ok: true; userId: number }
  | { ok: false; code: "INVALID_OR_EXPIRED" }

type ResetEmail = {
  userId: number
  email: string
  token: string
  resetUrl?: string
  requestId?: string
}

function emailStatement(db: Db, mail: ResetEmail, now: number): AtomicStatement {
  const payload: Record<string, unknown> = {
    userId: mail.userId,
    email: mail.email,
    token: mail.token,
  }
  if (mail.resetUrl) {
    const url = new URL(mail.resetUrl)
    url.searchParams.set("token", mail.token)
    payload.url = url.toString()
  }
  return db
    .insert(outbox)
    .values({
      publicId: newPublicId("evt_"),
      kind: "notify",
      event: PASSWORD_RESET_EMAIL_EVENT,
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
 * Starts a password reset (`08-kimlik-dogrulama` §2): in one `atomic()`, earlier unused tokens are
 * retired, a hashed single-use token is inserted and the e-mail row is written to the outbox.
 * A missing account writes nothing and returns the same result; the token is generated and hashed
 * before the lookup either way, so the obvious timing difference is not there.
 */
export async function requestPasswordReset(
  p: Pick<Platform, "db" | "atomic">,
  input: RequestPasswordResetInput,
  now: number,
): Promise<RequestPasswordResetResult> {
  const email = input.email.trim().toLowerCase()
  const token = generateToken(PASSWORD_RESET_TOKEN_PREFIX)
  const tokenHash = await hashToken(token)

  const [account] = await p.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)
  if (!account) return { ok: true }

  const expiresAt = now + (input.ttlMs ?? PASSWORD_RESET_TTL_MS)
  await p.atomic([
    // One live reset link per account: a new request makes the previous ones unusable.
    p.db
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(and(eq(passwordResetTokens.userId, account.id), isNull(passwordResetTokens.usedAt)))
      .toSQL(),
    p.db
      .insert(passwordResetTokens)
      .values({ userId: account.id, tokenHash, expiresAt, createdAt: now })
      .toSQL(),
    emailStatement(
      p.db,
      { userId: account.id, email, token, resetUrl: input.resetUrl, requestId: input.requestId },
      now,
    ),
  ])
  return { ok: true }
}

/**
 * Marks the token used with a conditional `UPDATE ... WHERE used_at IS NULL`; the row count decides
 * the winner, so two concurrent consumers cannot both succeed. Returns the account the caller may
 * then update the password for (password hashing stays outside core).
 */
export async function consumePasswordResetToken(
  p: Pick<Platform, "db" | "atomic">,
  token: string,
  now: number,
): Promise<ConsumePasswordResetResult> {
  const tokenHash = await hashToken(token)
  const [affected] = await p.atomic([
    p.db
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      )
      .toSQL(),
  ])
  if (affected !== 1) return { ok: false, code: "INVALID_OR_EXPIRED" }

  const [row] = await p.db
    .select({ userId: passwordResetTokens.userId })
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1)
  return row ? { ok: true, userId: row.userId } : { ok: false, code: "INVALID_OR_EXPIRED" }
}

/**
 * Undoes a successful `consumePasswordResetToken` when the password write that followed it failed,
 * so the customer can retry with the same link. Only the consumption stamped at `usedAt` is undone.
 */
export async function restorePasswordResetToken(
  p: Pick<Platform, "db" | "atomic">,
  token: string,
  usedAt: number,
): Promise<void> {
  const tokenHash = await hashToken(token)
  await p.atomic([
    p.db
      .update(passwordResetTokens)
      .set({ usedAt: null })
      .where(
        and(eq(passwordResetTokens.tokenHash, tokenHash), eq(passwordResetTokens.usedAt, usedAt)),
      )
      .toSQL(),
  ])
}

import { authHandoffs } from "@openmers/db"
import { and, eq, gt, isNull } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../platform"
import { generateToken, hashToken } from "../ids"

/** 60 seconds by design (`08-kimlik-dogrulama` §3); the code travels out of band, not in the URL. */
export const HANDOFF_TTL_MS = 60 * 1000

/** One-time secret family; the plain code is returned once and only its digest is stored. */
export const HANDOFF_TOKEN_PREFIX = "otk_"

export type IssueHandoffInput = {
  /** Customer (`users.id`) the exchanged web session will belong to. */
  userId: number
  ttlMs?: number
}

export type IssueHandoffResult = { token: string; expiresAt: number }

export type ExchangeHandoffResult =
  | { ok: true; userId: number }
  | { ok: false; code: "INVALID_OR_EXPIRED" }

/**
 * Issues a checkout handoff code for the mobile app: in one `atomic()`, earlier unused codes of the
 * same customer are retired and the digest of the new code is inserted. The plain code is returned
 * to the caller and never stored.
 */
export async function issueHandoff(
  p: Pick<Platform, "db" | "atomic">,
  input: IssueHandoffInput,
  now: number,
): Promise<IssueHandoffResult> {
  const token = generateToken(HANDOFF_TOKEN_PREFIX)
  const tokenHash = await hashToken(token)
  const expiresAt = now + (input.ttlMs ?? HANDOFF_TTL_MS)

  const statements: AtomicStatement[] = [
    // One live code per customer: a new handoff makes the previous one unusable.
    p.db
      .update(authHandoffs)
      .set({ usedAt: now })
      .where(and(eq(authHandoffs.userId, input.userId), isNull(authHandoffs.usedAt)))
      .toSQL(),
    p.db
      .insert(authHandoffs)
      .values({ userId: input.userId, tokenHash, expiresAt, createdAt: now })
      .toSQL(),
  ]
  await p.atomic(statements)
  return { token, expiresAt }
}

/**
 * Exchanges a handoff code with a conditional `UPDATE ... WHERE used_at IS NULL AND expires_at > now`;
 * the row count decides the winner, so a concurrent second exchange loses. Unknown, expired and
 * already used codes return the same result.
 */
export async function exchangeHandoff(
  p: Pick<Platform, "db" | "atomic">,
  token: string,
  now: number,
): Promise<ExchangeHandoffResult> {
  const tokenHash = await hashToken(token)
  const [affected] = await p.atomic([
    p.db
      .update(authHandoffs)
      .set({ usedAt: now })
      .where(
        and(
          eq(authHandoffs.tokenHash, tokenHash),
          isNull(authHandoffs.usedAt),
          gt(authHandoffs.expiresAt, now),
        ),
      )
      .toSQL(),
  ])
  if (affected !== 1) return { ok: false, code: "INVALID_OR_EXPIRED" }

  const [row] = await p.db
    .select({ userId: authHandoffs.userId })
    .from(authHandoffs)
    .where(eq(authHandoffs.tokenHash, tokenHash))
    .limit(1)
  return row ? { ok: true, userId: row.userId } : { ok: false, code: "INVALID_OR_EXPIRED" }
}

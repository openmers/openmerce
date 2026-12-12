import { outbox, users } from "@openmers/db"
import { and, eq, gt, sql } from "drizzle-orm"
import type { Platform } from "../../platform"

/** Outbox event the mailer consumes for a customer verification link; written by the auth instance. */
export const VERIFICATION_EMAIL_EVENT = "customer.verification_email"

/** One verification mail per account per minute, at most five per day (sign-up mail included). */
export const VERIFICATION_RESEND_INTERVAL_MS = 60_000
export const VERIFICATION_RESEND_DAILY_CAP = 5
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Whether a new verification mail may be sent for `email`. The budget is counted from the outbox rows
 * of the account, so it holds across processes and runtimes. Unknown and already verified addresses
 * always pass: the auth layer answers those generically, and a limit on them alone would reveal which
 * addresses have an unverified account.
 * shortcut: the payload `userId` filter scans the day's outbox rows; add an indexed column if it grows.
 */
export async function canResendVerification(
  p: Pick<Platform, "db">,
  email: string,
  now: number,
): Promise<boolean> {
  const [account] = await p.db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email.trim().toLowerCase()), eq(users.emailVerified, false)))
    .limit(1)
  if (!account) return true

  const sent = await p.db
    .select({ createdAt: outbox.createdAt })
    .from(outbox)
    .where(
      and(
        eq(outbox.kind, "notify"),
        eq(outbox.event, VERIFICATION_EMAIL_EVENT),
        gt(outbox.createdAt, now - DAY_MS),
        sql`json_extract(${outbox.payload}, '$.userId') = ${account.id}`,
      ),
    )
  if (sent.length >= VERIFICATION_RESEND_DAILY_CAP) return false
  return sent.every((row) => row.createdAt <= now - VERIFICATION_RESEND_INTERVAL_MS)
}

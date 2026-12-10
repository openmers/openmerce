import {
  type consentPurposes,
  type consentSources,
  consents,
  customerConsentState,
  customers,
} from "@openmers/db"
import { and, desc, eq, isNull, type SQL } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { normalizeEmail } from "../email/normalizeEmail"
import type { CustomersCtx } from "../types"

/** Checkout consent code (`shop.checkout.reserve` `consents[]`) that grants marketing e-mail. */
export const MARKETING_EMAIL_CONSENT = "marketing_email"

export type ConsentPurpose = (typeof consentPurposes)[number]
export type ConsentSource = (typeof consentSources)[number]

export type RecordConsentInput = {
  customerId: number
  granted: boolean
  source: ConsentSource
  /** Defaults to `marketing`; only the e-mail channel is delivered today. */
  purpose?: ConsentPurpose
  /** Required by the schema when `source = admin`. */
  reason?: string | null
  /** Legal text version the customer saw, when known. */
  textVersion?: string | null
}

export type CurrentConsent = { granted: boolean; source: ConsentSource; createdAt: number }

/** Append-only log row plus the per-customer state row; both go in the caller's `atomic()`. */
export function consentStatements(
  p: Pick<Platform, "db">,
  input: RecordConsentInput,
  now: number,
): AtomicStatement[] {
  const purpose = input.purpose ?? "marketing"
  const status = input.granted ? "granted" : "withdrawn"
  return [
    p.db
      .insert(consents)
      .values({
        customerId: input.customerId,
        channel: "email",
        purpose,
        status,
        source: input.source,
        reason: input.reason ?? null,
        textVersion: input.textVersion ?? null,
        createdAt: now,
      })
      .toSQL(),
    p.db
      .insert(customerConsentState)
      .values({ customerId: input.customerId, channel: "email", purpose, status, updatedAt: now })
      .onConflictDoUpdate({
        target: [
          customerConsentState.customerId,
          customerConsentState.channel,
          customerConsentState.purpose,
        ],
        set: { status, updatedAt: now },
      })
      .toSQL(),
  ]
}

/** Records one consent decision (11-musteriler §consents): never updates or deletes a log row. */
export async function recordConsent(ctx: CustomersCtx, input: RecordConsentInput): Promise<void> {
  await ctx.platform.atomic(consentStatements(ctx.platform, input, ctx.now))
}

/** `null` for a malformed address, so lookups by untrusted input never throw. */
export function tryNormalizeEmail(email: string): string | null {
  try {
    return normalizeEmail(email)
  } catch {
    return null
  }
}

export async function customerIdByEmail(
  p: Pick<Platform, "db">,
  normalized: string,
): Promise<number | null> {
  const [row] = await p.db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.emailNormalized, normalized))
    .limit(1)
  return row?.id ?? null
}

async function latest(
  p: Pick<Platform, "db">,
  who: SQL | undefined,
  purpose: ConsentPurpose,
): Promise<CurrentConsent | null> {
  const [row] = await p.db
    .select({ status: consents.status, source: consents.source, createdAt: consents.createdAt })
    .from(consents)
    .innerJoin(customers, eq(customers.id, consents.customerId))
    .where(and(who, eq(consents.channel, "email"), eq(consents.purpose, purpose)))
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1)
  return row
    ? { granted: row.status === "granted", source: row.source, createdAt: row.createdAt }
    : null
}

/** The latest e-mail consent row for an address; `null` when none was ever recorded. */
export async function currentConsent(
  p: Pick<Platform, "db">,
  email: string,
  purpose: ConsentPurpose = "marketing",
): Promise<CurrentConsent | null> {
  const normalized = tryNormalizeEmail(email)
  if (!normalized) return null
  return latest(p, eq(customers.emailNormalized, normalized), purpose)
}

/** Same as `currentConsent`, by the session customer's id (account area). */
export async function customerConsent(
  p: Pick<Platform, "db">,
  customerId: number,
  purpose: ConsentPurpose = "marketing",
): Promise<CurrentConsent | null> {
  return latest(p, eq(customers.id, customerId), purpose)
}

/** Marketing mail needs a granted latest consent on an address that has not hard-bounced. */
export async function canSendMarketing(p: Pick<Platform, "db">, email: string): Promise<boolean> {
  const normalized = tryNormalizeEmail(email)
  if (!normalized) return false
  const consent = await latest(
    p,
    and(eq(customers.emailNormalized, normalized), isNull(customers.emailBouncedAt)),
    "marketing",
  )
  return consent?.granted === true
}

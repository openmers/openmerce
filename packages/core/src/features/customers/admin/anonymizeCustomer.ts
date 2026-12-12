import {
  accounts,
  addresses,
  authHandoffs,
  authVerifications,
  cartLines,
  carts,
  customerChannels,
  customerConsentState,
  customerGroupMembers,
  customerNotes,
  customerPaymentMethods,
  customers,
  customerTags,
  notificationLog,
  outbox,
  passkeys,
  passwordResetTokens,
  sessions,
  twoFactors,
  users,
  wishlistItems,
} from "@openmers/db"
import { and, eq, inArray, sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR, type CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { backInStockErasureStatement } from "../../backInStock"
import { reviewAnonymizeStatement } from "../../reviews"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"
import { checkAnonymizePreconditions } from "./anonymizePreconditions"

export type AnonymizeCustomerInput = {
  customerPublicId: string
  channelId: number
  /** Request clock; defaults to `Date.now()` when called outside a request context. */
  now?: number
  requestId?: string
  actor?: CtxActor
}

/**
 * GDPR erasure (`11-musteriler`): irreversibly detaches the customer's identity while the commercial
 * record stays. Runs as one `atomic()` batch:
 *
 * - the customer row is kept (orders reference it) only as `state = anonymized`, `anon+<id>@invalid`,
 *   no profile fields and no `user_id`;
 * - the linked account's identity rows and login credentials are removed, so it can never sign in again;
 * - addresses, payment methods, notes, tags, group links, consent state, favourites, back-in-stock
 *   subscriptions (also guest ones of the same address) and active carts
 *   are hard-deleted;
 * - reviews stay published but lose the customer link and show an anonymous name;
 * - `consents` (append-only marketing evidence) is untouched;
 * - orders, payments, refunds, returns and documents are **untouched** for legal retention.
 *
 * A channel-scoped miss reads as `NOT_FOUND`; `legal_hold` refuses with `LEGAL_HOLD`; open orders
 * or open returns refuse with `ANONYMIZE_BLOCKED`; an already anonymized row is an idempotent no-op.
 */
export async function anonymizeCustomer(
  platform: Platform,
  input: AnonymizeCustomerInput,
): Promise<{ changed: boolean }> {
  const now = input.now ?? Date.now()
  const db = platform.db

  const [row] = await db
    .select({
      id: customers.id,
      state: customers.state,
      legalHold: customers.legalHold,
      userId: customers.userId,
      email: customers.email,
      phone: customers.phone,
    })
    .from(customers)
    .where(
      and(
        eq(customers.publicId, input.customerPublicId),
        sql`EXISTS (SELECT 1 FROM ${customerChannels}
          WHERE ${customerChannels.customerId} = ${customers.id}
            AND ${customerChannels.channelId} = ${input.channelId})`,
      ),
    )
    .limit(1)
  if (!row) throw new CustomerError("NOT_FOUND", "customer not found")
  if (row.state === "anonymized") return { changed: false }
  if (row.legalHold) throw new CustomerError("LEGAL_HOLD", "customer is under legal hold")
  const preconditions = await checkAnonymizePreconditions(platform, row.id)
  if (preconditions.blockers.length > 0) {
    throw new CustomerError(
      "ANONYMIZE_BLOCKED",
      `customer cannot be anonymized: ${preconditions.blockers.join(", ")}`,
      {
        blockers: preconditions.blockers,
        openOrders: preconditions.openOrders,
        openReturns: preconditions.openReturns,
      },
    )
  }

  const userId = row.userId
  let userEmail: string | null = null
  if (userId !== null) {
    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    userEmail = user?.email ?? null
  }

  const guard = sql`${customers.state} <> 'anonymized' AND ${customers.legalHold} = 0`
  // Audit only when this batch actually erased the row (the guarded update above ran).
  const erased = sql`EXISTS (SELECT 1 FROM ${customers} WHERE ${customers.id} = ${row.id}
    AND ${customers.state} = 'anonymized')`
  const cartIds = sql`(${cartLines.cartId} IN (SELECT ${carts.id} FROM ${carts}
    WHERE ${carts.customerId} = ${row.id} AND ${carts.status} = 'active'))`
  const verificationMatch = userEmail
    ? sql`(${authVerifications.identifier} = ${userEmail}
        OR ${authVerifications.identifier} LIKE ${`%:${userEmail.replace(/[\\%_]/g, "\\$&")}`} ESCAPE '\\'
        OR ${authVerifications.value} = ${String(userId)})`
    : null

  // Whole JSON string values only: a substring match would also hit `joan@x.com` for `an@x.com`.
  const payloadHas = (value: string) =>
    sql`EXISTS (SELECT 1 FROM json_tree(${outbox.payload}) WHERE type = 'text' AND value = ${value})`

  const stmts = [
    // Detach the profile first: the default-address FKs and `user_id` must be cleared before those
    // rows are deleted.
    db
      .update(customers)
      .set({
        state: "anonymized",
        email: sql`'anon+' || ${customers.id} || '@invalid'`,
        emailNormalized: sql`'anon+' || ${customers.id} || '@invalid'`,
        emailVerifiedAt: null,
        firstName: null,
        lastName: null,
        companyName: null,
        phone: null,
        locale: null,
        userId: null,
        defaultShippingAddressId: null,
        defaultBillingAddressId: null,
        customFields: null,
        metadata: null,
        privateMetadata: null,
        version: sql`${customers.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(customers.id, row.id), guard))
      .toSQL(),
    // Delivery traces: the recipient column is rewritten; unsent jobs for this address are dropped
    // and finished/dead ones lose their payload body (it carries the address and name).
    ...[row.email, row.phone]
      .filter((v): v is string => !!v)
      .flatMap((value) => [
        db
          .update(notificationLog)
          .set({ recipient: `anon+${row.id}@invalid` })
          .where(eq(notificationLog.recipient, value))
          .toSQL(),
        db
          .delete(outbox)
          .where(and(inArray(outbox.status, ["pending", "failed"]), payloadHas(value)))
          .toSQL(),
        db
          .update(outbox)
          .set({ payload: {} })
          .where(and(inArray(outbox.status, ["sent", "dead"]), payloadHas(value)))
          .toSQL(),
      ]),
    db.delete(sessions).where(eq(sessions.customerId, row.id)).toSQL(),
    ...(userId === null
      ? []
      : [
          db.delete(sessions).where(eq(sessions.userId, userId)).toSQL(),
          db.delete(accounts).where(eq(accounts.userId, userId)).toSQL(),
          db.delete(passkeys).where(eq(passkeys.userId, userId)).toSQL(),
          db.delete(twoFactors).where(eq(twoFactors.userId, userId)).toSQL(),
          ...(verificationMatch
            ? [db.delete(authVerifications).where(verificationMatch).toSQL()]
            : []),
          db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId)).toSQL(),
          db.delete(authHandoffs).where(eq(authHandoffs.userId, userId)).toSQL(),
        ]),
    db.delete(customerPaymentMethods).where(eq(customerPaymentMethods.customerId, row.id)).toSQL(),
    db.delete(customerNotes).where(eq(customerNotes.customerId, row.id)).toSQL(),
    db.delete(customerTags).where(eq(customerTags.customerId, row.id)).toSQL(),
    db.delete(customerGroupMembers).where(eq(customerGroupMembers.customerId, row.id)).toSQL(),
    db.delete(cartLines).where(cartIds).toSQL(),
    db
      .delete(carts)
      .where(and(eq(carts.customerId, row.id), eq(carts.status, "active")))
      .toSQL(),
    db.delete(customerConsentState).where(eq(customerConsentState.customerId, row.id)).toSQL(),
    db.delete(addresses).where(eq(addresses.customerId, row.id)).toSQL(),
    db.delete(wishlistItems).where(eq(wishlistItems.customerId, row.id)).toSQL(),
    reviewAnonymizeStatement(db, row.id),
    backInStockErasureStatement(db, row.id, row.email),
    ...(userId === null ? [] : [db.delete(users).where(eq(users.id, userId)).toSQL()]),
    auditStatement(
      db,
      {
        actor: auditActorOf(input.actor ?? ANONYMOUS_ACTOR),
        action: "customers:write",
        entityType: "customer",
        entityPublicId: input.customerPublicId,
        channelId: input.channelId,
        after: { op: "anonymize" },
        requestId: input.requestId,
      },
      now,
      erased,
    ),
  ]

  const result = await platform.atomic(stmts)
  const changed = (result[0] ?? 0) > 0
  if (!changed) {
    // The guarded update lost: either another request anonymized it or a legal hold was added.
    const [current] = await db
      .select({ state: customers.state, legalHold: customers.legalHold })
      .from(customers)
      .where(eq(customers.id, row.id))
      .limit(1)
    if (current?.legalHold) throw new CustomerError("LEGAL_HOLD", "customer is under legal hold")
    if (current?.state !== "anonymized") {
      throw new CustomerError("NOT_FOUND", "customer not found")
    }
    return { changed: false }
  }
  return { changed: true }
}

import { channels, paymentMethodChannels, paymentMethods } from "@openmers/db"
import { inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, guardedInsertStatement } from "../../../platform"
import { PAYMENT_CHECKERS, PAYMENT_HANDLERS } from "../registry/handlers"
import { PaymentMethodAdminError } from "./types"

type Json = Record<string, unknown>

// A key is secret-looking when one of its camelCase/underscore/dash parts is one of these words.
// `iban`, `accountName` and `bankName` are account details, not secrets, so they stay allowed.
const SECRET_KEY_PARTS = new Set(["secret", "key", "token", "password"])

function keyParts(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 0)
}

/**
 * Rejects a `handler_args`/`checker_args` object whose key looks like a secret (a `secret`, `key`,
 * `token` or `password` part, recursively). Values are never echoed in the error; the vault owns them.
 */
export function assertNoSecretArgs(args: Json | null | undefined, field: string): void {
  if (!args) return
  const stack: { key: string; value: unknown; path: string }[] = Object.entries(args).map(
    ([key, value]) => ({ key, value, path: key }),
  )
  while (stack.length > 0) {
    const entry = stack.pop()
    if (!entry) break
    if (keyParts(entry.key).some((part) => SECRET_KEY_PARTS.has(part))) {
      throw new PaymentMethodAdminError(
        "INVALID_INPUT",
        `${field} contains a secret-looking key "${entry.path}"; store secrets in the secrets vault`,
      )
    }
    if (Array.isArray(entry.value)) {
      for (const [index, value] of entry.value.entries()) {
        stack.push({ key: entry.key, value, path: `${entry.path}[${index}]` })
      }
    } else if (entry.value !== null && typeof entry.value === "object") {
      for (const [key, value] of Object.entries(entry.value as Json)) {
        stack.push({ key, value, path: `${entry.path}.${key}` })
      }
    }
  }
}

/**
 * Validates `handler_code` + `handler_args` against the built-in handler registry: an unknown code or
 * arguments rejected by its schema is `INVALID_INPUT`. The stored row is therefore always invokable
 * and the registry still sees it after a reload.
 */
export function validateHandler(code: string, args: unknown): Json {
  const def = PAYMENT_HANDLERS.get(code)
  if (!def) {
    throw new PaymentMethodAdminError("INVALID_INPUT", `unknown payment handler: ${code}`)
  }
  assertNoSecretArgs(args as Json | undefined, "handler args")
  const parsed = def.args.safeParse(args ?? {})
  if (!parsed.success) {
    throw new PaymentMethodAdminError("INVALID_INPUT", `${code}: ${parsed.error.message}`)
  }
  return parsed.data as Json
}

/**
 * Validates `checker_code` + `checker_args` against the checker registry. No checkers are built yet, so
 * a non-null code is always `INVALID_INPUT` (and a method with a checker is never offered anyway).
 */
export function validateChecker(code: string, args: unknown): Json {
  const def = PAYMENT_CHECKERS.get(code)
  if (!def) {
    throw new PaymentMethodAdminError("INVALID_INPUT", `unknown payment checker: ${code}`)
  }
  assertNoSecretArgs(args as Json | undefined, "checker args")
  const parsed = def.args.safeParse(args ?? {})
  if (!parsed.success) {
    throw new PaymentMethodAdminError("INVALID_INPUT", `${code}: ${parsed.error.message}`)
  }
  return parsed.data as Json
}

/** Position orders the offered methods; it is a non-negative safe integer. */
export function assertPosition(value: number | undefined): void {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
    throw new PaymentMethodAdminError("INVALID_INPUT", "invalid position")
  }
}

/** Trims a checker code; blank/null means "no checker". */
export function normalizeCheckerCode(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new PaymentMethodAdminError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new PaymentMethodAdminError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

export function paymentMethodIdByCode(code: string): SQL {
  return sql`(SELECT ${paymentMethods.id} FROM ${paymentMethods} WHERE ${paymentMethods.code} = ${code})`
}

export function paymentMethodExistsGuard(code: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${paymentMethods} WHERE ${paymentMethods.code} = ${code})`
}

/** Channel link inserts bound to the payment method still existing. */
export function paymentMethodChannelStatements(
  code: string,
  channelIds: readonly number[],
  now: number,
): AtomicStatement[] {
  const paymentMethodId = paymentMethodIdByCode(code)
  const guard = paymentMethodExistsGuard(code)
  return channelIds.map((channelId) =>
    guardedInsertStatement(
      paymentMethodChannels,
      { paymentMethodId, channelId, createdAt: now },
      guard,
    ),
  )
}

/** Maps SQLite constraint errors to expected payment method errors; others are rethrown. */
export function mapPaymentMethodWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /code/i.test(message)) {
    throw new PaymentMethodAdminError("CONFLICT", "payment method code is already used")
  }
  throw error
}

export function paymentMethodChangedJob(code: string, requestId?: string) {
  return {
    kind: "event" as const,
    event: "payment_method.changed",
    payload: { paymentMethod: code },
    dedupeKey: `payment_method:${code}`,
    requestId,
  }
}

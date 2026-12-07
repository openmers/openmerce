import {
  channels,
  shippingMethodChannels,
  shippingMethods,
  stockLocations,
  taxCategories,
  zones,
} from "@openmers/db"
import { eq, inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, guardedInsertStatement } from "../../../platform"
import { BUILT_IN_CALCULATORS } from "../calculators"
import { ShippingMethodAdminError } from "./types"

type Json = Record<string, unknown>

/**
 * Validates `calculator_code` + `calculator_args` against the built-in calculators: an unknown code or
 * arguments rejected by the schema is `INVALID_INPUT`. The stored row can therefore always be quoted.
 */
export function validateCalculator(code: string, args: unknown): Json {
  const def = BUILT_IN_CALCULATORS.get(code)
  if (!def) throw new ShippingMethodAdminError("INVALID_INPUT", `unknown calculator: ${code}`)
  const parsed = def.args.safeParse(args ?? {})
  if (!parsed.success) {
    throw new ShippingMethodAdminError("INVALID_INPUT", `${code}: ${parsed.error.message}`)
  }
  return parsed.data as Json
}

/** Zone `public_id` → internal id; `null`/omitted means "everywhere". Unknown zone is `INVALID_INPUT`. */
export async function resolveZoneId(
  db: Db,
  publicId: string | null | undefined,
): Promise<number | null> {
  if (publicId === null || publicId === undefined) return null
  const row = (
    await db.select({ id: zones.id }).from(zones).where(eq(zones.publicId, publicId)).limit(1)
  )[0]
  if (!row) throw new ShippingMethodAdminError("INVALID_INPUT", `unknown zone: ${publicId}`)
  return row.id
}

/** Tax category `code` → internal id; unknown code is `INVALID_INPUT`. */
export async function resolveTaxCategoryId(db: Db, code: string): Promise<number> {
  const row = (
    await db
      .select({ id: taxCategories.id })
      .from(taxCategories)
      .where(eq(taxCategories.code, code))
      .limit(1)
  )[0]
  if (!row) throw new ShippingMethodAdminError("INVALID_INPUT", `unknown tax category: ${code}`)
  return row.id
}

/** Pickup location `public_id` → internal id; `null`/omitted means "not pickup". */
export async function resolvePickupLocationId(
  db: Db,
  publicId: string | null | undefined,
): Promise<number | null> {
  if (publicId === null || publicId === undefined) return null
  const row = (
    await db
      .select({ id: stockLocations.id })
      .from(stockLocations)
      .where(eq(stockLocations.publicId, publicId))
      .limit(1)
  )[0]
  if (!row) {
    throw new ShippingMethodAdminError("INVALID_INPUT", `unknown pickup location: ${publicId}`)
  }
  return row.id
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new ShippingMethodAdminError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new ShippingMethodAdminError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

export function shippingMethodIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${shippingMethods.id} FROM ${shippingMethods} WHERE ${shippingMethods.publicId} = ${publicId})`
}

export function shippingMethodExistsGuard(publicId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${shippingMethods} WHERE ${shippingMethods.publicId} = ${publicId})`
}

/** Channel link inserts bound to the shipping method still existing. */
export function shippingMethodChannelStatements(
  publicId: string,
  channelIds: readonly number[],
  now: number,
): AtomicStatement[] {
  const shippingMethodId = shippingMethodIdByPublicId(publicId)
  const guard = shippingMethodExistsGuard(publicId)
  return channelIds.map((channelId) =>
    guardedInsertStatement(
      shippingMethodChannels,
      { shippingMethodId, channelId, createdAt: now },
      guard,
    ),
  )
}

/** Maps SQLite constraint errors to expected shipping method errors; others are rethrown. */
export function mapShippingMethodWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /public_id/i.test(message)) {
    throw new ShippingMethodAdminError("CONFLICT", "public id is already used")
  }
  throw error
}

/** Trims a checker code; blank means "no checker". */
export function normalizeCheckerCode(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

export function shippingMethodChangedJob(publicId: string, requestId?: string) {
  return {
    kind: "event" as const,
    event: "shipping_method.changed",
    payload: { shippingMethod: publicId },
    dedupeKey: `shipping_method:${publicId}`,
    requestId,
  }
}

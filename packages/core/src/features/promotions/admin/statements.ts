import { channels, promotionChannels, promotions } from "@openmers/db"
import { eq, inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, guardedInsertStatement } from "../../../platform"
import { BUILT_IN_ACTIONS } from "../operations/actions"
import { BUILT_IN_CONDITIONS } from "../operations/conditions"
import { PromotionAdminError, type PromotionRule, type PromotionRuleInput } from "./types"

/** Minimal shape of an operation registry entry: its Zod argument schema. */
type RuleDef = {
  args: {
    safeParse(
      value: unknown,
    ): { success: true; data: unknown } | { success: false; error: { message: string } }
  }
}
type RuleDefs = ReadonlyMap<string, RuleDef>

/**
 * Validates condition/action rules against the existing registries: an unknown `code` or arguments
 * rejected by the schema is `INVALID_INPUT`. The same rules are compiled again later; this gate keeps
 * an invalid row out of `promotions` in the first place.
 */
export function validateRules(
  rules: readonly PromotionRuleInput[],
  defs: RuleDefs,
  kind: "condition" | "action",
): PromotionRule[] {
  return rules.map((rule) => {
    const def = defs.get(rule.code)
    if (!def) throw new PromotionAdminError("INVALID_INPUT", `unknown ${kind}: ${rule.code}`)
    const parsed = def.args.safeParse(rule.args ?? {})
    if (!parsed.success) {
      throw new PromotionAdminError("INVALID_INPUT", `${rule.code}: ${parsed.error.message}`)
    }
    return { code: rule.code, args: parsed.data as Record<string, unknown> }
  })
}

export function conditionDefs(): RuleDefs {
  return BUILT_IN_CONDITIONS as unknown as RuleDefs
}

export function actionDefs(): RuleDefs {
  return BUILT_IN_ACTIONS as unknown as RuleDefs
}

export function assertPromotionWindow(
  startsAt: number | null | undefined,
  endsAt: number | null | undefined,
): void {
  if (startsAt !== null && startsAt !== undefined && !Number.isSafeInteger(startsAt)) {
    throw new PromotionAdminError("INVALID_INPUT", "invalid start timestamp")
  }
  if (endsAt !== null && endsAt !== undefined && !Number.isSafeInteger(endsAt)) {
    throw new PromotionAdminError("INVALID_INPUT", "invalid end timestamp")
  }
  if (startsAt !== null && startsAt !== undefined && endsAt !== null && endsAt !== undefined) {
    if (startsAt >= endsAt) {
      throw new PromotionAdminError("INVALID_INPUT", "start must be before end")
    }
  }
}

export function assertLimit(value: number | null | undefined, label: string): void {
  if (value !== null && value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
    throw new PromotionAdminError("INVALID_INPUT", `invalid ${label}`)
  }
}

export function assertPriority(value: number | undefined): void {
  if (value !== undefined && !Number.isSafeInteger(value)) {
    throw new PromotionAdminError("INVALID_INPUT", "invalid priority")
  }
}

/** `null`/blank coupon codes mean "no coupon"; the stored value is trimmed. */
export function normalizeCouponCode(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

export function promotionIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${promotions.id} FROM ${promotions} WHERE ${promotions.publicId} = ${publicId})`
}

export function promotionExistsGuard(publicId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${promotions} WHERE ${promotions.publicId} = ${publicId})`
}

export function promotionVersionGuard(publicId: string, version: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${promotions}
    WHERE ${promotions.publicId} = ${publicId} AND ${promotions.version} = ${version})`
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new PromotionAdminError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new PromotionAdminError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

/** Channel link inserts bound to the promotion still existing. */
export function promotionChannelStatements(
  publicId: string,
  channelIds: readonly number[],
  now: number,
): AtomicStatement[] {
  const promotionId = promotionIdByPublicId(publicId)
  const guard = promotionExistsGuard(publicId)
  return channelIds.map((channelId) =>
    guardedInsertStatement(promotionChannels, { promotionId, channelId, createdAt: now }, guard),
  )
}

/** Version miss: `NOT_FOUND` when the promotion is gone, otherwise a stale-version `CONFLICT`. */
export async function classifyPromotionMiss(db: Db, publicId: string): Promise<never> {
  const row = (
    await db
      .select({ id: promotions.id })
      .from(promotions)
      .where(eq(promotions.publicId, publicId))
      .limit(1)
  )[0]
  if (!row) throw new PromotionAdminError("NOT_FOUND", "promotion not found")
  throw new PromotionAdminError("CONFLICT", "version conflict: promotion changed concurrently")
}

/** Maps SQLite constraint errors to expected promotion errors; others are rethrown. */
export function mapPromotionWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /coupon_code/i.test(message)) {
    throw new PromotionAdminError("CONFLICT", "coupon code is already used")
  }
  if (/UNIQUE/i.test(message) && /public_id/i.test(message)) {
    throw new PromotionAdminError("CONFLICT", "public id is already used")
  }
  throw error
}

export function promotionChangedJob(publicId: string, requestId?: string) {
  return {
    kind: "event" as const,
    event: "promotion.changed",
    payload: { promotion: publicId },
    dedupeKey: `promotion:${publicId}`,
    requestId,
  }
}

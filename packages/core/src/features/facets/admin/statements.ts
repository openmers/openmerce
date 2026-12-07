import {
  channels,
  facetChannels,
  facets,
  facetValueChannels,
  facetValues,
  productFacetValues,
  products,
  productVariants,
  variantFacetValues,
} from "@openmers/db"
import { and, eq, inArray, isNull, type SQL, sql } from "drizzle-orm"
import {
  type AtomicStatement,
  type Db,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { CATALOG_LISTINGS } from "../../cache"
import { reindexJob } from "../../catalog"
import { enqueueStatement } from "../../outbox"
import { FacetAdminError, type FacetTranslation, type FacetTranslationInput } from "./types"

/** A code is required and trimmed; the contract also bounds its length. */
export function normalizeCode(value: string, label: string): string {
  const code = value.trim()
  if (code.length === 0) throw new FacetAdminError("INVALID_INPUT", `${label} cannot be empty`)
  return code
}

/**
 * Validates a translation set: a non-empty list, a non-empty lang/name per row, and one row per lang.
 * The stored set is always a full replacement, so a stale language is removed by sending it absent.
 */
export function normalizeTranslations(
  input: readonly FacetTranslationInput[],
  label: string,
): FacetTranslation[] {
  if (input.length === 0) {
    throw new FacetAdminError("INVALID_INPUT", `${label} needs at least one translation`)
  }
  const seen = new Set<string>()
  return input.map((row) => {
    const lang = row.lang.trim()
    const name = row.name.trim()
    if (lang.length === 0 || name.length === 0) {
      throw new FacetAdminError("INVALID_INPUT", `${label} has an empty lang or name`)
    }
    if (seen.has(lang)) {
      throw new FacetAdminError("INVALID_INPUT", `duplicate ${label} language: ${lang}`)
    }
    seen.add(lang)
    return { lang, name }
  })
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new FacetAdminError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new FacetAdminError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

export function facetIdByCode(code: string): SQL {
  return sql`(SELECT ${facets.id} FROM ${facets} WHERE ${facets.code} = ${code})`
}

export function facetExistsGuard(code: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${facets} WHERE ${facets.code} = ${code})`
}

export function facetValueIdByCode(facetCode: string, code: string): SQL {
  return sql`(SELECT ${facetValues.id} FROM ${facetValues}
    WHERE ${facetValues.facetId} = ${facetIdByCode(facetCode)} AND ${facetValues.code} = ${code})`
}

export function facetValueExistsGuard(facetCode: string, code: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${facetValues}
    WHERE ${facetValues.facetId} = ${facetIdByCode(facetCode)} AND ${facetValues.code} = ${code})`
}

export function facetChannelStatements(
  code: string,
  channelIds: readonly number[],
  now: number,
): AtomicStatement[] {
  const facetId = facetIdByCode(code)
  const guard = facetExistsGuard(code)
  return channelIds.map((channelId) =>
    guardedInsertStatement(facetChannels, { facetId, channelId, createdAt: now }, guard),
  )
}

export function facetValueChannelStatements(
  facetCode: string,
  code: string,
  channelIds: readonly number[],
  now: number,
): AtomicStatement[] {
  const facetValueId = facetValueIdByCode(facetCode, code)
  const guard = facetValueExistsGuard(facetCode, code)
  return channelIds.map((channelId) =>
    guardedInsertStatement(facetValueChannels, { facetValueId, channelId, createdAt: now }, guard),
  )
}

/** A new record joins the caller's channel and the default channel, like a product (01-kanallar §2). */
export function newFacetChannelStatement(code: string, channelId: number, now: number) {
  return sqlStatement(sql`INSERT INTO ${facetChannels} ("facet_id", "channel_id", "created_at")
    SELECT ${facetIdByCode(code)}, "id", ${now} FROM ${channels}
    WHERE "id" = ${channelId} OR "is_default" = 1`)
}

export function newFacetValueChannelStatement(
  facetCode: string,
  code: string,
  channelId: number,
  now: number,
) {
  return sqlStatement(sql`INSERT INTO ${facetValueChannels} ("facet_value_id", "channel_id", "created_at")
    SELECT ${facetValueIdByCode(facetCode, code)}, "id", ${now} FROM ${channels}
    WHERE "id" = ${channelId} OR "is_default" = 1`)
}

/**
 * Products whose read model depends on any value of the facet: the product-level and the variant-level
 * links both count. Deleted products are skipped; their rows are already gone.
 */
export async function facetProductPublicIds(db: Db, facetCode: string): Promise<string[]> {
  const productRows = await db
    .selectDistinct({ publicId: products.publicId })
    .from(productFacetValues)
    .innerJoin(products, eq(products.id, productFacetValues.productId))
    .innerJoin(facetValues, eq(facetValues.id, productFacetValues.facetValueId))
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(and(eq(facets.code, facetCode), isNull(products.deletedAt)))
  const variantRows = await db
    .selectDistinct({ publicId: products.publicId })
    .from(variantFacetValues)
    .innerJoin(productVariants, eq(productVariants.id, variantFacetValues.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(facetValues, eq(facetValues.id, variantFacetValues.facetValueId))
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(and(eq(facets.code, facetCode), isNull(products.deletedAt)))
  return [...new Set([...productRows, ...variantRows].map((row) => row.publicId))]
}

/** Products linked to one facet value, at product or variant level; deleted products are skipped. */
export async function facetValueProductPublicIds(
  db: Db,
  facetCode: string,
  code: string,
): Promise<string[]> {
  const productRows = await db
    .selectDistinct({ publicId: products.publicId })
    .from(productFacetValues)
    .innerJoin(products, eq(products.id, productFacetValues.productId))
    .innerJoin(facetValues, eq(facetValues.id, productFacetValues.facetValueId))
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(and(eq(facets.code, facetCode), eq(facetValues.code, code), isNull(products.deletedAt)))
  const variantRows = await db
    .selectDistinct({ publicId: products.publicId })
    .from(variantFacetValues)
    .innerJoin(productVariants, eq(productVariants.id, variantFacetValues.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(facetValues, eq(facetValues.id, variantFacetValues.facetValueId))
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(and(eq(facets.code, facetCode), eq(facetValues.code, code), isNull(products.deletedAt)))
  return [...new Set([...productRows, ...variantRows].map((row) => row.publicId))]
}

/** `reindex(product)` jobs for the affected products; duplicates are merged by the outbox dedupe key. */
export function reindexStatements(
  db: Db,
  productPublicIds: readonly string[],
  now: number,
  requestId?: string,
  guard?: SQL,
): AtomicStatement[] {
  return productPublicIds.map((publicId) =>
    enqueueStatement(db, reindexJob(publicId, requestId), now, guard),
  )
}

/** The catalog listing and facet count reads carry this tag (see `cache/policy.ts`). */
export async function purgeCatalogListings(platform: { purge(tags: string[]): Promise<unknown> }) {
  await platform.purge([CATALOG_LISTINGS])
}

/** Maps SQLite constraint errors to expected facet errors; others are rethrown. */
export function mapFacetWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /facet_values/i.test(message)) {
    throw new FacetAdminError("CONFLICT", "facet value code is already used in this facet")
  }
  if (/UNIQUE/i.test(message) && /facets/i.test(message)) {
    throw new FacetAdminError("CONFLICT", "facet code is already used")
  }
  throw error
}

/** Counts product/variant links of one facet value. */
export async function facetValueReferenceCount(db: Db, facetValueId: number): Promise<number> {
  const [productLinks = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(productFacetValues)
    .where(eq(productFacetValues.facetValueId, facetValueId))
  const [variantLinks = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(variantFacetValues)
    .where(eq(variantFacetValues.facetValueId, facetValueId))
  return Number(productLinks.n) + Number(variantLinks.n)
}

/** Counts product/variant links of every value of the facet. */
export async function facetReferenceCount(db: Db, facetId: number): Promise<number> {
  const values = await db
    .select({ id: facetValues.id })
    .from(facetValues)
    .where(eq(facetValues.facetId, facetId))
  let total = 0
  for (const value of values) total += await facetValueReferenceCount(db, value.id)
  return total
}

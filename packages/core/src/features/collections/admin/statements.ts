import { channels, collectionChannels, collections } from "@openmers/db"
import { inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../../platform"
import { CATALOG_LISTINGS } from "../../cache"
import { reindexJob } from "../../catalog"
import { enqueueStatement } from "../../outbox"
import { CollectionError, type CollectionTranslationInput } from "./types"

/** A non-empty `filters` list would need the rule engine; manual membership only for now. */
export function assertManualFilters(filters: readonly unknown[] | undefined): void {
  if (filters !== undefined && filters.length > 0) {
    throw new CollectionError(
      "INVALID_INPUT",
      "rule-based collection filters are not supported yet",
    )
  }
}

/** Validates a translation set: non-empty rows, one row per lang, and the slug resolution inputs. */
export function normalizeTranslations(
  input: readonly CollectionTranslationInput[],
): CollectionTranslationInput[] {
  if (input.length === 0) {
    throw new CollectionError("INVALID_INPUT", "collection needs at least one translation")
  }
  const seen = new Set<string>()
  return input.map((row) => {
    const lang = row.lang.trim()
    const name = row.name.trim()
    if (lang.length === 0 || name.length === 0) {
      throw new CollectionError("INVALID_INPUT", "a translation has an empty lang or name")
    }
    if (seen.has(lang)) {
      throw new CollectionError("INVALID_INPUT", `duplicate collection language: ${lang}`)
    }
    seen.add(lang)
    return { ...row, lang, name }
  })
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new CollectionError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new CollectionError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

export function collectionIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${collections.id} FROM ${collections} WHERE ${collections.publicId} = ${publicId})`
}

export function collectionExistsGuard(publicId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${collections}
    WHERE ${collections.publicId} = ${publicId} AND ${collections.deletedAt} IS NULL)`
}

export function collectionVersionGuard(publicId: string, version: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${collections}
    WHERE ${collections.publicId} = ${publicId}
      AND ${collections.version} = ${version}
      AND ${collections.deletedAt} IS NULL)`
}

export function collectionChannelStatements(
  publicId: string,
  channelIds: readonly number[],
  now: number,
  guard: SQL = sql`1 = 1`,
): AtomicStatement[] {
  const collectionId = collectionIdByPublicId(publicId)
  return channelIds.map((channelId) =>
    sqlStatement(sql`INSERT INTO ${collectionChannels} ("collection_id", "channel_id", "created_at")
      SELECT ${collectionId}, ${channelId}, ${now} WHERE ${guard}`),
  )
}

/** A new record joins the caller's channel and the default channel, like a product. */
export function newCollectionChannelStatement(publicId: string, channelId: number, now: number) {
  return sqlStatement(sql`INSERT INTO ${collectionChannels} ("collection_id", "channel_id", "created_at")
    SELECT ${collectionIdByPublicId(publicId)}, "id", ${now} FROM ${channels}
    WHERE "id" = ${channelId} OR "is_default" = 1`)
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

/** The catalog listing reads carry this tag (see `cache/policy.ts`). */
export async function purgeCatalogListings(platform: { purge(tags: string[]): Promise<unknown> }) {
  await platform.purge([CATALOG_LISTINGS])
}

/** Maps SQLite constraint errors to expected collection errors; others are rethrown. */
export function mapCollectionWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /collection_translations/i.test(message)) {
    throw new CollectionError("CONFLICT", "collection slug is already used")
  }
  throw error
}

export {
  MAX_PRODUCTS,
  memberProductPublicIds,
  replaceAffectedProducts,
  resolveAssignableProductIds,
  variantIdsOfProducts,
} from "./membershipStatements"
export { depthOf, isAncestor, MAX_DEPTH, subtreeHeight } from "./tree"

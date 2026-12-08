import { channels, pageChannels, pages } from "@openmers/db"
import { inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../platform"
import { PAGES } from "../cache"
import { PageError, type PageTranslationInput } from "./types"

/** Validates a translation set: non-empty rows, one row per lang, and the slug resolution inputs. */
export function normalizeTranslations(
  input: readonly PageTranslationInput[],
): PageTranslationInput[] {
  if (input.length === 0) {
    throw new PageError("INVALID_INPUT", "page needs at least one translation")
  }
  const seen = new Set<string>()
  return input.map((row) => {
    const lang = row.lang.trim()
    const title = row.title.trim()
    if (lang.length === 0 || title.length === 0) {
      throw new PageError("INVALID_INPUT", "a translation has an empty lang or title")
    }
    if (seen.has(lang)) throw new PageError("INVALID_INPUT", `duplicate page language: ${lang}`)
    seen.add(lang)
    return { ...row, lang, title }
  })
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new PageError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new PageError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

export function pageIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${pages.id} FROM ${pages} WHERE ${pages.publicId} = ${publicId})`
}

export function pageVersionGuard(publicId: string, version: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${pages}
    WHERE ${pages.publicId} = ${publicId}
      AND ${pages.version} = ${version}
      AND ${pages.deletedAt} IS NULL)`
}

export function pageChannelStatements(
  publicId: string,
  channelIds: readonly number[],
  now: number,
  guard: SQL = sql`1 = 1`,
): AtomicStatement[] {
  const pageId = pageIdByPublicId(publicId)
  return channelIds.map((channelId) =>
    sqlStatement(sql`INSERT INTO ${pageChannels} ("page_id", "channel_id", "created_at")
      SELECT ${pageId}, ${channelId}, ${now} WHERE ${guard}`),
  )
}

/** A new page joins the caller's channel and the default channel. */
export function newPageChannelStatement(publicId: string, channelId: number, now: number) {
  return sqlStatement(sql`INSERT INTO ${pageChannels} ("page_id", "channel_id", "created_at")
    SELECT ${pageIdByPublicId(publicId)}, "id", ${now} FROM ${channels}
    WHERE "id" = ${channelId} OR "is_default" = 1`)
}

/** Storefront page reads carry this tag (see `cache/policy.ts`); a write purges it. */
export async function purgePages(platform: { purge(tags: string[]): Promise<unknown> }) {
  await platform.purge([PAGES])
}

/** Maps SQLite constraint errors to expected page errors; others are rethrown. */
export function mapPageWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /page_translations/i.test(message)) {
    throw new PageError("CONFLICT", "page slug is already used")
  }
  throw error
}

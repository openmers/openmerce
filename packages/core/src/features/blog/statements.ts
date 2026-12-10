import { channels, media, mediaChannels, postChannels, posts, postTags } from "@openmers/db"
import { and, eq, inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../platform"
import { BLOG } from "../cache"
import { PostError, type PostTranslationInput } from "./types"

/** Validates a translation set: non-empty rows, one row per lang, and the slug resolution inputs. */
export function normalizeTranslations(
  input: readonly PostTranslationInput[],
): PostTranslationInput[] {
  if (input.length === 0) {
    throw new PostError("INVALID_INPUT", "post needs at least one translation")
  }
  const seen = new Set<string>()
  return input.map((row) => {
    const lang = row.lang.trim()
    const title = row.title.trim()
    if (lang.length === 0 || title.length === 0) {
      throw new PostError("INVALID_INPUT", "a translation has an empty lang or title")
    }
    if (seen.has(lang)) throw new PostError("INVALID_INPUT", `duplicate post language: ${lang}`)
    seen.add(lang)
    return { ...row, lang, title }
  })
}

/** Resolves channel `public_id`s to internal ids, rejecting duplicates and unknown channels. */
export async function resolveChannelIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new PostError("INVALID_INPUT", "duplicate channel id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: channels.id, publicId: channels.publicId })
    .from(channels)
    .where(inArray(channels.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new PostError("INVALID_INPUT", `unknown channel: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

/** Resolves tag `public_id`s to internal ids, rejecting duplicates and unknown/live tags. */
export async function resolveTagIds(db: Db, publicIds: readonly string[]): Promise<number[]> {
  const unique = [...new Set(publicIds)]
  if (unique.length !== publicIds.length) {
    throw new PostError("INVALID_INPUT", "duplicate tag id")
  }
  if (unique.length === 0) return []
  const rows = await db
    .select({ id: postTags.id, publicId: postTags.publicId })
    .from(postTags)
    .where(inArray(postTags.publicId, unique))
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((row) => row.publicId))
    const missing = unique.filter((publicId) => !found.has(publicId))
    throw new PostError("INVALID_INPUT", `unknown tag: ${missing.join(", ")}`)
  }
  const byPublicId = new Map(rows.map((row) => [row.publicId, row.id]))
  return unique.map((publicId) => byPublicId.get(publicId) as number)
}

/** Cover media: ready public image attached to `channelId`; unknown/foreign `NOT_FOUND`, non-image `INVALID_INPUT`. */
export async function resolveCoverMediaId(
  db: Db,
  channelId: number,
  publicId: string,
): Promise<number> {
  const rows = await db
    .select({ id: media.id, bucket: media.bucket, mime: media.mime })
    .from(media)
    .innerJoin(
      mediaChannels,
      and(eq(mediaChannels.mediaId, media.id), eq(mediaChannels.channelId, channelId)),
    )
    .where(and(eq(media.publicId, publicId), eq(media.status, "ready")))
    .limit(1)
  const row = rows[0]
  if (!row) throw new PostError("NOT_FOUND", "cover media not found in this channel")
  if (row.bucket !== "public" || !(row.mime ?? "").startsWith("image/")) {
    throw new PostError("INVALID_INPUT", "cover media must be a public image")
  }
  return row.id
}

export function postIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${posts.id} FROM ${posts} WHERE ${posts.publicId} = ${publicId})`
}

export function postVersionGuard(publicId: string, version: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${posts}
    WHERE ${posts.publicId} = ${publicId}
      AND ${posts.version} = ${version}
      AND ${posts.deletedAt} IS NULL)`
}

export function postChannelStatements(
  publicId: string,
  channelIds: readonly number[],
  now: number,
  guard: SQL = sql`1 = 1`,
): AtomicStatement[] {
  const postId = postIdByPublicId(publicId)
  return channelIds.map((channelId) =>
    sqlStatement(sql`INSERT INTO ${postChannels} ("post_id", "channel_id", "created_at")
      SELECT ${postId}, ${channelId}, ${now} WHERE ${guard}`),
  )
}

/** A new post joins the caller's channel and the default channel. */
export function newPostChannelStatement(publicId: string, channelId: number, now: number) {
  return sqlStatement(sql`INSERT INTO ${postChannels} ("post_id", "channel_id", "created_at")
    SELECT ${postIdByPublicId(publicId)}, "id", ${now} FROM ${channels}
    WHERE "id" = ${channelId} OR "is_default" = 1`)
}

/** Resolves the publish timestamp: explicit wins, otherwise stamp `now` on the first publish. */
export function resolvePublishedAt(
  status: string,
  stored: number | null,
  explicit: number | null | undefined,
  now: number,
): number | null {
  if (explicit !== undefined) return explicit
  if (status === "published" && stored === null) return now
  return stored
}

/** Storefront blog reads carry this tag (see `cache/policy.ts`); a write purges it. */
export async function purgeBlog(platform: { purge(tags: string[]): Promise<unknown> }) {
  await platform.purge([BLOG])
}

/** Maps SQLite constraint errors to expected post errors; others are rethrown. */
export function mapPostWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /post_translations/i.test(message)) {
    throw new PostError("CONFLICT", "post slug is already used")
  }
  throw error
}

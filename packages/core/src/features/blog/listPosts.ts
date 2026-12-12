import {
  channels,
  postChannels,
  posts,
  postTagLinks,
  postTags,
  postTranslations,
} from "@openmers/db"
import { and, asc, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm"
import type { PostAdminCtx, PostListItem, PostStatus } from "./types"
import { PostError } from "./types"

export type ListPostsInput = {
  cursor?: string
  limit?: number
  status?: PostStatus
  /** Tag `public_id`. */
  tag?: string
  /** Title contains this text (any language). */
  q?: string
}

export const POST_PAGE_DEFAULT = 100
export const POST_PAGE_MAX = 250

export function postPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? POST_PAGE_DEFAULT), POST_PAGE_MAX)
}

type Cursor = { publishedAt: number | null; id: number }
const CURSOR_SHAPE = /^(n|\d{1,15}):(\d{1,15})$/

function decodeCursor(value: string): Cursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new PostError("INVALID_INPUT", "invalid cursor")
  return {
    publishedAt: match[1] === "n" ? null : Number(match[1]),
    id: Number(match[2]),
  }
}

function olderThan(cursor: Cursor): SQL {
  if (cursor.publishedAt === null) {
    return and(isNull(posts.publishedAt), sql`${posts.id} < ${cursor.id}`) as SQL
  }
  const newer = or(
    sql`${posts.publishedAt} < ${cursor.publishedAt}`,
    and(sql`${posts.publishedAt} = ${cursor.publishedAt}`, sql`${posts.id} < ${cursor.id}`),
  )
  return or(isNull(posts.publishedAt), newer) as SQL
}

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/** Keyset list ordered by `published_at DESC, id DESC` (drafts with no date last). */
export async function listPosts(
  ctx: Pick<PostAdminCtx, "platform" | "channel" | "lang">,
  input: ListPostsInput = {},
): Promise<{ items: PostListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = postPageSize(input.limit)
  const fallback = ctx.channel.defaultLang
  const filters: SQL[] = [
    isNull(posts.deletedAt),
    or(
      sql`EXISTS (SELECT 1 FROM ${postChannels}
        WHERE ${postChannels.postId} = ${posts.id}
          AND ${postChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${postChannels} WHERE ${postChannels.postId} = ${posts.id})`,
    ) as SQL,
  ]
  if (input.status) filters.push(eq(posts.status, input.status))
  if (input.tag) {
    filters.push(
      sql`EXISTS (SELECT 1 FROM ${postTagLinks}
        JOIN ${postTags} ON ${postTags.id} = ${postTagLinks.tagId}
        WHERE ${postTagLinks.postId} = ${posts.id}
          AND ${postTags.publicId} = ${input.tag}
          AND ${postTags.deletedAt} IS NULL)`,
    )
  }
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    filters.push(sql`EXISTS (SELECT 1 FROM ${postTranslations}
      WHERE ${postTranslations.postId} = ${posts.id}
        AND ${postTranslations.title} LIKE ${`%${escapeLike(term)}%`} ESCAPE '\\')`)
  }
  if (input.cursor) filters.push(olderThan(decodeCursor(input.cursor)))

  const rows = await db
    .select({
      id: posts.id,
      publicId: posts.publicId,
      version: posts.version,
      status: posts.status,
      publishedAt: posts.publishedAt,
      createdAt: posts.createdAt,
      updatedAt: posts.updatedAt,
    })
    .from(posts)
    .where(and(...filters))
    .orderBy(
      sql`${posts.publishedAt} IS NULL ASC`,
      sql`${posts.publishedAt} DESC`,
      sql`${posts.id} DESC`,
    )
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const ids = page.map((row) => row.id)
  const [translations, channelRows, tagRows] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select({
            postId: postTranslations.postId,
            lang: postTranslations.lang,
            title: postTranslations.title,
            slug: postTranslations.slug,
          })
          .from(postTranslations)
          .where(inArray(postTranslations.postId, ids))
          .orderBy(asc(postTranslations.lang)),
    ids.length === 0
      ? []
      : db
          .select({ postId: postChannels.postId, publicId: channels.publicId })
          .from(postChannels)
          .innerJoin(channels, eq(channels.id, postChannels.channelId))
          .where(inArray(postChannels.postId, ids))
          .orderBy(asc(channels.id)),
    ids.length === 0
      ? []
      : db
          .select({ postId: postTagLinks.postId, publicId: postTags.publicId })
          .from(postTagLinks)
          .innerJoin(postTags, eq(postTags.id, postTagLinks.tagId))
          .where(and(inArray(postTagLinks.postId, ids), isNull(postTags.deletedAt)))
          .orderBy(asc(postTags.id)),
  ])

  const items = page.map((row) => {
    const forPost = translations.filter((entry) => entry.postId === row.id)
    const chosen =
      forPost.find((entry) => entry.lang === ctx.lang) ??
      forPost.find((entry) => entry.lang === fallback) ??
      forPost[0]
    return {
      publicId: row.publicId,
      version: row.version,
      status: row.status as PostStatus,
      title: chosen?.title ?? "",
      slug: chosen?.slug ?? "",
      publishedAt: row.publishedAt ?? null,
      channelIds: channelRows.filter((entry) => entry.postId === row.id).map((e) => e.publicId),
      tagIds: tagRows.filter((entry) => entry.postId === row.id).map((e) => e.publicId),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  })
  const last = page.at(-1)
  return {
    items,
    nextCursor: rows.length > limit && last ? `${last.publishedAt ?? "n"}:${last.id}` : null,
  }
}

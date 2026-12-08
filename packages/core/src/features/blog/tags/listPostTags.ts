import { postTags, postTagTranslations } from "@openmers/db"
import { and, asc, eq, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm"
import { type PostAdminCtx, PostError } from "../types"
import type { PostTagListItem } from "./types"

export type ListPostTagsInput = {
  cursor?: string
  limit?: number
}

export const TAG_PAGE_DEFAULT = 100
export const TAG_PAGE_MAX = 250

function pageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? TAG_PAGE_DEFAULT), TAG_PAGE_MAX)
}

type Cursor = { createdAt: number; publicId: string }
const CURSOR_SHAPE = /^(\d{1,15}):([A-Za-z0-9_]{1,64})$/

function decodeCursor(value: string): Cursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new PostError("INVALID_INPUT", "invalid cursor")
  return { createdAt: Number(match[1]), publicId: match[2] as string }
}

/** Keyset page over `(created_at, public_id)` descending; tags are global. */
export async function listPostTags(
  ctx: Pick<PostAdminCtx, "platform" | "channel" | "lang">,
  input: ListPostTagsInput = {},
): Promise<{ items: PostTagListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = pageSize(input.limit)
  const fallback = ctx.channel.defaultLang
  const filters: SQL[] = [isNull(postTags.deletedAt)]
  if (input.cursor) {
    const cursor = decodeCursor(input.cursor)
    filters.push(
      or(
        lt(postTags.createdAt, cursor.createdAt),
        and(eq(postTags.createdAt, cursor.createdAt), lt(postTags.publicId, cursor.publicId)),
      ) as SQL,
    )
  }

  const rows = await db
    .select({
      id: postTags.id,
      publicId: postTags.publicId,
      version: postTags.version,
      createdAt: postTags.createdAt,
      updatedAt: postTags.updatedAt,
    })
    .from(postTags)
    .where(and(...filters))
    .orderBy(sql`${postTags.createdAt} DESC`, sql`${postTags.publicId} DESC`)
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const ids = page.map((row) => row.id)
  const translations =
    ids.length === 0
      ? []
      : await db
          .select({
            tagId: postTagTranslations.tagId,
            lang: postTagTranslations.lang,
            name: postTagTranslations.name,
            slug: postTagTranslations.slug,
          })
          .from(postTagTranslations)
          .where(inArray(postTagTranslations.tagId, ids))
          .orderBy(asc(postTagTranslations.lang))

  const items = page.map((row) => {
    const forTag = translations.filter((entry) => entry.tagId === row.id)
    const chosen =
      forTag.find((entry) => entry.lang === ctx.lang) ??
      forTag.find((entry) => entry.lang === fallback) ??
      forTag[0]
    return {
      publicId: row.publicId,
      version: row.version,
      name: chosen?.name ?? "",
      slug: chosen?.slug ?? "",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  })
  const last = page.at(-1)
  return {
    items,
    nextCursor: rows.length > limit && last ? `${last.createdAt}:${last.publicId}` : null,
  }
}

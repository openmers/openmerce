import { channels, pageChannels, pages, pageTranslations } from "@openmers/db"
import { and, asc, eq, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm"
import type { PageAdminCtx, PageListItem, PageStatus } from "./types"
import { PageError } from "./types"

export type ListPagesInput = {
  cursor?: string
  limit?: number
  /** Title search over every language. */
  q?: string
  status?: PageStatus
}

export const PAGE_PAGE_DEFAULT = 100
export const PAGE_PAGE_MAX = 250

export function pagePageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? PAGE_PAGE_DEFAULT), PAGE_PAGE_MAX)
}

type Cursor = { createdAt: number; publicId: string }
const CURSOR_SHAPE = /^(\d{1,15}):([A-Za-z0-9_]{1,64})$/

function decodeCursor(value: string): Cursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new PageError("INVALID_INPUT", "invalid cursor")
  return { createdAt: Number(match[1]), publicId: match[2] as string }
}

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/** Keyset page over `(created_at, public_id)` descending. */
export async function listPages(
  ctx: Pick<PageAdminCtx, "platform" | "channel" | "lang">,
  input: ListPagesInput = {},
): Promise<{ items: PageListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = pagePageSize(input.limit)
  const fallback = ctx.channel.defaultLang
  const filters: SQL[] = [
    isNull(pages.deletedAt),
    or(
      sql`EXISTS (SELECT 1 FROM ${pageChannels}
        WHERE ${pageChannels.pageId} = ${pages.id}
          AND ${pageChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${pageChannels} WHERE ${pageChannels.pageId} = ${pages.id})`,
    ) as SQL,
  ]
  if (input.status) filters.push(eq(pages.status, input.status))
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    const pattern = `%${escapeLike(term)}%`
    filters.push(sql`EXISTS (SELECT 1 FROM ${pageTranslations}
      WHERE ${pageTranslations.pageId} = ${pages.id}
        AND ${pageTranslations.title} LIKE ${pattern} ESCAPE '\\')`)
  }
  if (input.cursor) {
    const cursor = decodeCursor(input.cursor)
    const older = or(
      lt(pages.createdAt, cursor.createdAt),
      and(eq(pages.createdAt, cursor.createdAt), lt(pages.publicId, cursor.publicId)),
    )
    filters.push(older as SQL)
  }

  const rows = await db
    .select({
      id: pages.id,
      publicId: pages.publicId,
      version: pages.version,
      status: pages.status,
      createdAt: pages.createdAt,
      updatedAt: pages.updatedAt,
    })
    .from(pages)
    .where(and(...filters))
    .orderBy(sql`${pages.createdAt} DESC`, sql`${pages.publicId} DESC`)
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const ids = page.map((row) => row.id)
  const [translations, channelRows] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select({
            pageId: pageTranslations.pageId,
            lang: pageTranslations.lang,
            title: pageTranslations.title,
            slug: pageTranslations.slug,
          })
          .from(pageTranslations)
          .where(inArray(pageTranslations.pageId, ids))
          .orderBy(asc(pageTranslations.lang)),
    ids.length === 0
      ? []
      : db
          .select({ pageId: pageChannels.pageId, publicId: channels.publicId })
          .from(pageChannels)
          .innerJoin(channels, eq(channels.id, pageChannels.channelId))
          .where(inArray(pageChannels.pageId, ids))
          .orderBy(asc(channels.id)),
  ])

  const items = page.map((row) => {
    const forPage = translations.filter((entry) => entry.pageId === row.id)
    const chosen =
      forPage.find((entry) => entry.lang === ctx.lang) ??
      forPage.find((entry) => entry.lang === fallback) ??
      forPage[0]
    return {
      publicId: row.publicId,
      version: row.version,
      status: row.status as PageStatus,
      title: chosen?.title ?? "",
      slug: chosen?.slug ?? "",
      channelIds: channelRows.filter((entry) => entry.pageId === row.id).map((e) => e.publicId),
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

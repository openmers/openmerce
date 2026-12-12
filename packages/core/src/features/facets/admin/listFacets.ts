import { facetChannels, facets, facetTranslations } from "@openmers/db"
import { and, desc, eq, lt, or, type SQL, sql } from "drizzle-orm"
import { decodeFacetCursor, encodeFacetCursor } from "./cursor"
import type { FacetAdminCtx, FacetListItem } from "./types"

export type ListFacetsInput = {
  cursor?: string
  limit?: number
  private?: boolean
  /** Code or any-language name search. */
  q?: string
}

export const FACET_PAGE_DEFAULT = 50
export const FACET_PAGE_MAX = 100

export function facetPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? FACET_PAGE_DEFAULT), FACET_PAGE_MAX)
}

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/**
 * Keyset page over facets linked to the request channel plus unassigned facets (linked to no channel,
 * so they are visible nowhere but stay editable here); facets linked only to other channels are hidden,
 * `(updated_at, code)` descending.
 */
export async function listFacets(
  ctx: Pick<FacetAdminCtx, "platform" | "channel">,
  input: ListFacetsInput = {},
): Promise<{ items: FacetListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = facetPageSize(input.limit)
  const filters: SQL[] = [
    or(
      sql`EXISTS (SELECT 1 FROM ${facetChannels}
        WHERE ${facetChannels.facetId} = ${facets.id}
          AND ${facetChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${facetChannels}
        WHERE ${facetChannels.facetId} = ${facets.id})`,
    ) as SQL,
  ]
  if (input.private !== undefined) filters.push(eq(facets.private, input.private))
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    const pattern = `%${escapeLike(term)}%`
    filters.push(sql`(${facets.code} LIKE ${pattern} ESCAPE '\\' OR EXISTS (SELECT 1 FROM ${facetTranslations}
      WHERE ${facetTranslations.facetId} = ${facets.id}
        AND ${facetTranslations.name} LIKE ${pattern} ESCAPE '\\'))`)
  }
  if (input.cursor) {
    const cursor = decodeFacetCursor(input.cursor)
    const older = lt(facets.updatedAt, cursor.updatedAt)
    const tie = and(eq(facets.updatedAt, cursor.updatedAt), lt(facets.code, cursor.code))
    filters.push(or(older, tie) as SQL)
  }
  const rows = await db
    .select({
      code: facets.code,
      private: facets.private,
      createdAt: facets.createdAt,
      updatedAt: facets.updatedAt,
    })
    .from(facets)
    .where(and(...filters))
    .orderBy(desc(facets.updatedAt), desc(facets.code))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((row) => ({
      code: row.code,
      private: row.private,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    nextCursor: rows.length > limit && last ? encodeFacetCursor(last) : null,
  }
}

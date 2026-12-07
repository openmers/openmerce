import { sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"
import type { CatalogIndexCtx } from "./shared"

/**
 * Old slug -> current slug of the same product in this channel + language. The join to `product_view`
 * is the visibility gate: a draft, unpublished or other-channel product has no row and resolves to null.
 */
export function resolveSlugQuery(input: {
  channelId: number
  lang: string
  slug: string
}): AtomicStatement {
  return sqlStatement(sql`SELECT pv.slug AS slug, json_extract(pv.data, '$.product') AS product
    FROM slug_history sh
    JOIN product_view pv ON pv.product_id = sh.entity_id
      AND pv.channel_id = ${input.channelId} AND pv.lang = sh.lang
    WHERE sh.entity_type = 'product' AND sh.lang = ${input.lang} AND sh.slug = ${input.slug}
    LIMIT 1`)
}

/** `{ slug, product }` for a previously used slug, or `null` (unknown, unpublished, other channel). */
export async function resolveSlug(
  ctx: CatalogIndexCtx,
  slug: string,
): Promise<{ slug: string; product: string } | null> {
  const [rows = []] = await ctx.platform.batch([
    resolveSlugQuery({ channelId: ctx.channel.id, lang: ctx.lang, slug }),
  ])
  const row = rows[0]
  if (!row || typeof row.slug !== "string") return null
  return { slug: row.slug, product: typeof row.product === "string" ? row.product : "" }
}

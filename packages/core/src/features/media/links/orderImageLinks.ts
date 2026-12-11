import { sql } from "drizzle-orm"
import { chunked, type Platform, sqlStatement } from "../../../platform"
import { LINK_TTL_SECONDS } from "../types"

type Line = { publicId: string; personalization: Record<string, unknown> | null }

/**
 * Signed read links for the personalization images of an order: line public id → field key → URL.
 * Only `ready` private uploads of the cart this order was placed from count, so a value that merely
 * looks like another cart's media id never yields a link.
 */
export async function orderImageLinks(
  ctx: { platform: Pick<Platform, "batch" | "storage">; now: number },
  order: { publicId: string; lines: readonly Line[] },
): Promise<Map<string, Record<string, string>>> {
  const out = new Map<string, Record<string, string>>()
  const ids = [
    ...new Set(
      order.lines.flatMap((l) =>
        Object.values(l.personalization ?? {}).filter(
          (v): v is string => typeof v === "string" && v.startsWith("med_"),
        ),
      ),
    ),
  ]
  if (ids.length === 0) return out
  const results = await ctx.platform.batch(
    chunked(ids).map((chunk) => {
      const list = sql.join(
        chunk.map((id) => sql`${id}`),
        sql`, `,
      )
      return sqlStatement(sql`SELECT m."public_id", m."key" FROM "media" m
        JOIN "checkout_reservations" r ON r."cart_id" = m."owner_id"
        JOIN "orders" o ON o."reservation_id" = r."id"
        WHERE o."public_id" = ${order.publicId} AND m."public_id" IN (${list})
          AND m."owner_kind" = 'cart' AND m."bucket" = 'private' AND m."status" = 'ready'`)
    }),
  )
  const urls = new Map<string, string>()
  for (const r of results.flat()) {
    const url = await ctx.platform.storage.signedUrl(String(r.key), {
      method: "GET",
      expiresIn: LINK_TTL_SECONDS,
      now: ctx.now,
    })
    urls.set(String(r.public_id), url)
  }
  for (const line of order.lines) {
    const links: Record<string, string> = {}
    for (const [key, value] of Object.entries(line.personalization ?? {})) {
      const url = typeof value === "string" ? urls.get(value) : undefined
      if (url) links[key] = url
    }
    if (Object.keys(links).length > 0) out.set(line.publicId, links)
  }
  return out
}

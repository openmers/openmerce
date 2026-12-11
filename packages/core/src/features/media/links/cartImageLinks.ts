import { sql } from "drizzle-orm"
import { chunked, type Platform, sqlStatement } from "../../../platform"
import { LINK_TTL_SECONDS } from "../types"

type Line = { lineKey: string; personalization: Record<string, unknown> | null }

/**
 * Signed read links for the personalization images of the caller's cart: line key → field key → URL.
 * Only `ready` private uploads owned by this cart count, so a value that merely looks like another
 * cart's media id never yields a link.
 */
export async function cartImageLinks(
  ctx: { platform: Pick<Platform, "batch" | "storage">; now: number },
  cart: { id: number; lines: readonly Line[] },
): Promise<Map<string, Record<string, string>>> {
  const out = new Map<string, Record<string, string>>()
  const ids = [
    ...new Set(
      cart.lines.flatMap((l) =>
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
        WHERE m."owner_kind" = 'cart' AND m."owner_id" = ${cart.id}
          AND m."public_id" IN (${list})
          AND m."bucket" = 'private' AND m."status" = 'ready'`)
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
  for (const line of cart.lines) {
    const links: Record<string, string> = {}
    for (const [key, value] of Object.entries(line.personalization ?? {})) {
      const url = typeof value === "string" ? urls.get(value) : undefined
      if (url) links[key] = url
    }
    if (Object.keys(links).length > 0) out.set(line.lineKey, links)
  }
  return out
}

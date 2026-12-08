import { redirects } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import { normalizePath } from "./normalizePath"
import type { RedirectStatus, SeoAdminCtx } from "./types"

/**
 * One indexed lookup on `(channel_id, from_path)` for the storefront: `{ to, status }` or null.
 * `hits` is deliberately not updated here; the shop read path is read-only.
 */
export async function lookupRedirect(
  ctx: Pick<SeoAdminCtx, "platform" | "channel">,
  path: string,
): Promise<{ to: string; status: RedirectStatus } | null> {
  let fromPath: string
  try {
    fromPath = normalizePath(path)
  } catch {
    return null
  }
  const row = (
    await ctx.platform.db
      .select({ to: redirects.toPath, status: redirects.status })
      .from(redirects)
      .where(and(eq(redirects.channelId, ctx.channel.id), eq(redirects.fromPath, fromPath)))
      .limit(1)
  )[0]
  if (!row) return null
  return { to: row.to, status: row.status as RedirectStatus }
}

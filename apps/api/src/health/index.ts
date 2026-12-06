import type { Platform } from "@openmers/core"
import { sql } from "drizzle-orm"
import type { Context } from "hono"
import type { AppEnv } from "../http/env"

/**
 * `GET /healthz` (and `HEAD`, which Hono serves from the GET route): one cheap `select 1` against the
 * primary database. 200 `{ ok: true }` or 503 `{ ok: false }`; no version, commit or error detail.
 * Registered before channel resolution, so it answers on an unknown Host too.
 */
export function healthRoute(opts: { platform: Pick<Platform, "db"> }) {
  return async (c: Context<AppEnv>) => {
    c.header("cache-control", "no-store")
    try {
      await opts.platform.db.get(sql`select 1`)
      return c.json({ ok: true })
    } catch {
      return c.json({ ok: false }, 503)
    }
  }
}

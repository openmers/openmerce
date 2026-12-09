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

/** Runs one readiness probe; a thrown error is a failed check, never a 500. */
async function check(probe: () => unknown): Promise<boolean> {
  try {
    await probe()
    return true
  } catch {
    return false
  }
}

/**
 * `GET /readyz` (and `HEAD`): readiness, not liveness. 200 `{ ok: true }` only when the primary
 * database answers `select 1` and the outbox table is readable; otherwise 503 `{ ok: false }`.
 * No version, migration names or error text in the body; registered before channel resolution.
 *
 * The unapplied-migrations check is skipped: applied records are in `d1_migrations`
 * (`packages/core/src/features/system/queries/status.ts`), but the bundled migration file list is
 * only read from `OPENMERS_MIGRATIONS_DIR` on the filesystem at startup
 * (`apps/api/src/platform/node/migrate.ts`), so it is not cheaply available per request here.
 */
export function readyRoute(opts: { platform: Pick<Platform, "db"> }) {
  return async (c: Context<AppEnv>) => {
    c.header("cache-control", "no-store")
    const [db, outbox] = await Promise.all([
      check(() => opts.platform.db.get(sql`select 1`)),
      check(() => opts.platform.db.get(sql`select 1 from outbox limit 1`)),
    ])
    return db && outbox ? c.json({ ok: true }) : c.json({ ok: false }, 503)
  }
}

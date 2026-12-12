import { migrationCheck, type Platform, readAppliedMigrations } from "@openmers/core"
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

type ReadinessOptions = {
  platform: Pick<Platform, "db">
  /** Migration names shipped with the build; absent = this runtime cannot list them. */
  migrationFiles?: readonly string[]
}

/**
 * Known build migrations vs applied records. Without a file list (Workers) the check is `unknown`
 * and passes; a known and readable list with an unapplied name fails. A read error fails too, but
 * the database probe above already reports an unreachable database.
 */
async function migrationsReady(opts: ReadinessOptions): Promise<boolean> {
  if (!opts.migrationFiles) return true
  try {
    const applied = await readAppliedMigrations(opts.platform)
    return migrationCheck(opts.migrationFiles, applied).status !== "pending"
  } catch {
    return false
  }
}

/**
 * `GET /readyz` (and `HEAD`): readiness, not liveness. 200 `{ ok: true }` only when the primary
 * database answers `select 1`, the outbox table is readable, and every migration file known to the
 * build is applied; otherwise 503 `{ ok: false }`. A runtime that cannot list migrations (Workers)
 * reports that check as unknown and readiness ignores it. No version, migration names or error text
 * in the body; registered before channel resolution.
 */
export function readyRoute(opts: ReadinessOptions) {
  return async (c: Context<AppEnv>) => {
    c.header("cache-control", "no-store")
    const [db, outbox, migrations] = await Promise.all([
      check(() => opts.platform.db.get(sql`select 1`)),
      check(() => opts.platform.db.get(sql`select 1 from outbox limit 1`)),
      migrationsReady(opts),
    ])
    return db && outbox && migrations ? c.json({ ok: true }) : c.json({ ok: false }, 503)
  }
}

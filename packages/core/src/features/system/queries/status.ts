import { sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { countByStatus, type OutboxStatusCounts } from "../../outbox"

/** Readiness of the build's migration files against the applied records. */
export type MigrationCheck =
  | { status: "ok"; pending: 0 }
  | { status: "pending"; pending: number }
  | { status: "unknown"; pending: 0 }

export type MigrationStatus = {
  applied: number
  latest: string | null
  check: MigrationCheck
}

export type SystemStatus = {
  migrations: MigrationStatus
  outbox: OutboxStatusCounts
}

type MigrationNameRow = { name: string }

// `d1_migrations` is the bookkeeping table both the Node runner and `wrangler d1 migrations apply` write
// (same name and order); this read never touches the migrations themselves.
const MIGRATION_NAMES_QUERY = sql<MigrationNameRow>`SELECT name FROM d1_migrations ORDER BY id`

/**
 * Compares the migration files known to the build with the applied records. Without a file list
 * (e.g. Workers, where the migrations folder is not bundled) the check is `unknown` and must not
 * fail readiness.
 */
export function migrationCheck(
  files: readonly string[] | undefined,
  applied: readonly string[],
): MigrationCheck {
  if (!files) return { status: "unknown", pending: 0 }
  const done = new Set(applied)
  const pending = files.filter((name) => !done.has(name)).length
  return pending === 0 ? { status: "ok", pending: 0 } : { status: "pending", pending }
}

/** Applied migration names, oldest first; one query feeds the count, the latest name and the check. */
export async function readAppliedMigrations(p: Pick<Platform, "db">): Promise<string[]> {
  const rows = await p.db.all<MigrationNameRow>(MIGRATION_NAMES_QUERY)
  return rows.map((row) => row.name)
}

/** Migration bookkeeping and outbox counts; the API adds the version and server time. */
export async function readSystemStatus(
  p: Pick<Platform, "db">,
  files?: readonly string[],
): Promise<SystemStatus> {
  const [applied, outbox] = await Promise.all([readAppliedMigrations(p), countByStatus(p)])
  return {
    migrations: {
      applied: applied.length,
      latest: applied.at(-1) ?? null,
      check: migrationCheck(files, applied),
    },
    outbox,
  }
}

import { sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { countByStatus, type OutboxStatusCounts } from "../../outbox"

export type MigrationStatus = { applied: number; latest: string | null }

export type SystemStatus = {
  migrations: MigrationStatus
  outbox: OutboxStatusCounts
}

type MigrationRow = { applied: number; latest: string | null }

// `d1_migrations` is the bookkeeping table both the Node runner and `wrangler d1 migrations apply` write
// (same name and order); this read never touches the migrations themselves.
const MIGRATIONS_QUERY = sql<MigrationRow>`SELECT
  count(*) AS applied,
  (SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1) AS latest
  FROM d1_migrations`

/** Migration bookkeeping and outbox counts; the API adds the version and server time. */
export async function readSystemStatus(p: Pick<Platform, "db">): Promise<SystemStatus> {
  const [migration, outbox] = await Promise.all([
    p.db.get<MigrationRow>(MIGRATIONS_QUERY),
    countByStatus(p),
  ])
  return {
    migrations: {
      applied: Number(migration?.applied ?? 0),
      latest: migration?.latest ?? null,
    },
    outbox,
  }
}

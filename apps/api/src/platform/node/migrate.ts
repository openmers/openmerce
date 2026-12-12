import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { planMigrations } from "@openmers/db/migrator"
import type { NodeSqlite } from "./sqlite"

// Node migration runner (§6.10): applies the migration files that `d1_migrations` has not recorded
// yet. Ordering and validation stay in `@openmers/db` (`planMigrations`); this file only does I/O.
// Same record table as `wrangler d1 migrations apply`, so a database migrated by either side is fine.
const D1_MIGRATIONS = `CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
)`

/** Migration file names shipped with the build, sorted; used by the runner and the readiness check. */
export function listMigrationFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
}

/** Applies pending migrations from `dir` in order; each file and its record share one transaction. */
export function applyPendingMigrations(sqlite: NodeSqlite, dir: string): string[] {
  const db = sqlite.write
  db.exec(D1_MIGRATIONS)

  const applied = db.prepare("SELECT name FROM d1_migrations ORDER BY id").pluck().all() as string[]
  const files = listMigrationFiles(dir)
  const pending = planMigrations(files, applied)
  const record = db.prepare("INSERT INTO d1_migrations (name) VALUES (?)")

  for (const name of pending) {
    const sql = readFileSync(join(dir, name), "utf8")
    db.transaction(() => {
      db.exec(sql)
      record.run(name)
    })()
  }
  return pending
}

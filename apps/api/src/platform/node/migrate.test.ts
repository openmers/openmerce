import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { applyPendingMigrations } from "./migrate"
import { type NodeSqlite, openNodeSqlite } from "./sqlite"

const cleanups: Array<() => void> = []

function setup(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "openmers-migrate-"))
  const dir = join(root, "migrations")
  mkdirSync(dir, { recursive: true })
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql)
  const sqlite = openNodeSqlite(join(root, "db.sqlite"))
  cleanups.push(() => {
    sqlite.close()
    rmSync(root, { recursive: true, force: true })
  })
  return { dir, sqlite }
}

function appliedNames(sqlite: NodeSqlite): string[] {
  return sqlite.write
    .prepare("SELECT name FROM d1_migrations ORDER BY id")
    .pluck()
    .all() as string[]
}

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

describe("applyPendingMigrations", () => {
  it("applies every migration to a fresh database", () => {
    const { dir, sqlite } = setup({
      "0000_baseline.sql": "CREATE TABLE a (id INTEGER);",
      "0001_second.sql": "CREATE TABLE b (id INTEGER);",
    })

    expect(applyPendingMigrations(sqlite, dir)).toEqual(["0000_baseline.sql", "0001_second.sql"])
    expect(appliedNames(sqlite)).toEqual(["0000_baseline.sql", "0001_second.sql"])
    expect(
      sqlite.write.prepare("SELECT name FROM sqlite_master WHERE name = 'b'").pluck().get(),
    ).toBe("b")
  })

  it("is a no-op when everything is already applied", () => {
    const { dir, sqlite } = setup({
      "0000_baseline.sql": "CREATE TABLE a (id INTEGER);",
    })
    applyPendingMigrations(sqlite, dir)

    expect(applyPendingMigrations(sqlite, dir)).toEqual([])
    expect(appliedNames(sqlite)).toEqual(["0000_baseline.sql"])
  })

  it("applies only the newer file when one is added", () => {
    const { dir, sqlite } = setup({
      "0000_baseline.sql": "CREATE TABLE a (id INTEGER);",
    })
    applyPendingMigrations(sqlite, dir)
    writeFileSync(join(dir, "0001_second.sql"), "CREATE TABLE b (id INTEGER);")

    expect(applyPendingMigrations(sqlite, dir)).toEqual(["0001_second.sql"])
    expect(appliedNames(sqlite)).toEqual(["0000_baseline.sql", "0001_second.sql"])
  })
})

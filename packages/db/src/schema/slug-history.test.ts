import type Database from "better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { NOW, seeder } from "../testing/commerce"
import { openMigratedDb } from "../testing/sqlite"

// 0028_slug-history: real better-sqlite3 :memory:, foreign_keys=ON, fresh DB per test.
let db: Database.Database
let s: ReturnType<typeof seeder>
beforeEach(() => {
  db = openMigratedDb()
  s = seeder(db)
})
afterEach(() => db.close())

const row = (slug: string, lang = "en", entityId = 1) =>
  s.run(
    "INSERT INTO slug_history (entity_type, entity_id, lang, slug, created_at) VALUES ('product', ?, ?, ?, ?)",
    entityId,
    lang,
    slug,
    NOW,
  )

describe("slug_history", () => {
  it("unique (entity_type, lang, slug) and the entity index exist", () => {
    expect(s.indexSql("slug_history_uq")).toMatch(
      /UNIQUE INDEX .*\(`entity_type`, ?`lang`, ?`slug`\)/,
    )
    expect(s.indexSql("slug_history_entity_idx")).toMatch(/INDEX .*\(`entity_type`, ?`entity_id`\)/)
  })

  it("rejects the same slug for the same language but allows another language", () => {
    row("old")
    expect(() => row("old")).toThrow(/UNIQUE constraint failed/)
    row("old", "de")
    expect(row("other", "en", 2)).toBeGreaterThan(0)
  })
})

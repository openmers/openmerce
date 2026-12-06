import Database from "better-sqlite3"
import type { D1Binding, D1PreparedStatement, D1Result, D1Session } from "./bindings"

/**
 * A fake D1 binding backed by better-sqlite3 (`01-platform-arayuzu` §10 tests). It exposes the surface the
 * adapters use — `prepare/bind/batch/withSession/getBookmark`, `first/all/run` with `meta.changes` — so
 * ordering, rollback and read-session fallback can be proven in Node. The real Workers runtime is not
 * involved: query planning, D1's own limits and read replication are not simulated.
 */

export type FakeD1Options = {
  /** Omit to model a binding without the Sessions API. */
  withSession?: boolean
  /** Statements matching this SQL throw while executing (inside `batch` this rolls the batch back). */
  failSql?: RegExp
  /** Statements matching this SQL report `success: false` instead of throwing. */
  reportFailure?: RegExp
  /** Already-migrated database (e.g. `openTestDb()`); without it a fresh two-table in-memory one is made. */
  database?: Database.Database
}

export type FakeD1State = {
  /** One entry per `batch()` call, holding the statement SQL in order. */
  batchCalls: string[][]
  /** Constraints passed to `withSession`. */
  sessionConstraints: (string | undefined)[]
  bookmarkReads: number
}

export type FakeD1 = {
  binding: D1Binding
  sqlite: Database.Database
  state: FakeD1State
  close(): void
}

type FakeStatement = D1PreparedStatement & { readonly sql: string; execute(): D1Result }

/** D1's `raw()` returns value arrays; Drizzle's D1 driver reads every SELECT through it. */
function executeRaw(
  sqlite: Database.Database,
  sql: string,
  params: readonly unknown[],
  opts: FakeD1Options,
  columnNames: boolean,
): unknown[][] {
  if (opts.failSql?.test(sql)) throw new Error(`fake D1: statement failed: ${sql}`)
  if (opts.reportFailure?.test(sql)) return []
  const statement = sqlite.prepare(sql)
  if (!statement.reader) {
    statement.run(...(params as never[]))
    return []
  }
  const rows = statement.raw().all(...(params as never[])) as unknown[][]
  if (!columnNames) return rows
  return [statement.columns().map((column) => column.name), ...rows]
}

function executeStatement(
  sqlite: Database.Database,
  sql: string,
  params: readonly unknown[],
  opts: FakeD1Options,
): D1Result {
  if (opts.failSql?.test(sql)) throw new Error(`fake D1: statement failed: ${sql}`)
  if (opts.reportFailure?.test(sql)) return { success: false, results: [], meta: { changes: 0 } }
  const statement = sqlite.prepare(sql)
  if (statement.reader) {
    const results = statement.all(...(params as never[])) as Record<string, unknown>[]
    return { success: true, results, meta: { changes: 0 } }
  }
  const info = statement.run(...(params as never[]))
  return {
    success: true,
    results: [],
    meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) },
  }
}

function prepareStatement(
  sqlite: Database.Database,
  sql: string,
  params: readonly unknown[],
  opts: FakeD1Options,
): FakeStatement {
  const execute = () => executeStatement(sqlite, sql, params, opts)
  return {
    sql,
    bind: (...values: unknown[]) => prepareStatement(sqlite, sql, values, opts),
    async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
      const row = execute().results?.[0] as Record<string, unknown> | undefined
      if (!row) return null
      return (column ? row[column] : row) as T
    },
    async all<T = Record<string, unknown>>() {
      const result = execute()
      return { ...result, results: (result.results ?? []) as T[] }
    },
    async run() {
      return execute()
    },
    async raw(options) {
      return executeRaw(sqlite, sql, params, opts, options?.columnNames === true)
    },
    execute,
  }
}

function createSession(
  sqlite: Database.Database,
  state: FakeD1State,
  opts: FakeD1Options,
): D1Session {
  return {
    prepare: (sql: string) => prepareStatement(sqlite, sql, [], opts),
    async batch(statements: readonly D1PreparedStatement[]) {
      const fake = statements as readonly FakeStatement[]
      state.batchCalls.push(fake.map((s) => s.sql))
      const run = sqlite.transaction(() => fake.map((s) => s.execute()))
      return run()
    },
    getBookmark: () => {
      state.bookmarkReads++
      return `bm-${state.bookmarkReads}`
    },
  }
}

/** In-memory database with two small tables so tests can prove writes, rollbacks and `meta.changes`. */
export function createFakeD1(opts: FakeD1Options = {}): FakeD1 {
  const sqlite = opts.database ?? new Database(":memory:")
  sqlite.pragma("foreign_keys = ON")
  if (!opts.database) {
    sqlite.exec(`
      create table widget (id integer primary key autoincrement, name text not null);
      create table counter (id integer primary key, hits integer not null);
      insert into counter (id, hits) values (1, 0);
    `)
  }
  const state: FakeD1State = { batchCalls: [], sessionConstraints: [], bookmarkReads: 0 }
  const session = createSession(sqlite, state, opts)
  const binding: D1Binding = { ...session }
  if (opts.withSession) {
    binding.withSession = (constraint) => {
      state.sessionConstraints.push(constraint)
      return session
    }
  }
  return { binding, sqlite, state, close: () => sqlite.close() }
}

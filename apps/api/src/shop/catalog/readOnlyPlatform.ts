import type { AtomicStatement, BatchRows, Db, Platform } from "@openmers/core"

// The catalog queries speak `AtomicStatement` through `platform.batch`, so the read session is only
// exercised when those statements are prepared on the client behind `readDb`. Both drivers we build
// `Platform` from expose that client as `$client`: a D1 session (`prepare`/`bind`/`batch`) or a
// better-sqlite3 read connection (`prepare(...).all`).
type RawStatement = {
  all(...params: unknown[]): unknown[]
  bind?(...params: unknown[]): RawStatement
}

type RawClient = {
  prepare(sql: string): RawStatement
  batch?(stmts: RawStatement[]): Promise<{ results?: unknown[]; success?: boolean }[]>
}

function rawClient(readDb: Db): RawClient | undefined {
  return (readDb as unknown as { $client?: RawClient }).$client
}

/** Same shape and result mapping as the platform adapters, but on the read session. */
function readBatch(readDb: Db, fallback: Platform["batch"]): Platform["batch"] {
  const client = rawClient(readDb)
  if (!client) return fallback
  const sessionBatch = client.batch
  if (sessionBatch) {
    return async (queries: readonly AtomicStatement[]): Promise<BatchRows[]> => {
      if (queries.length === 0) return []
      const statements = queries.map((query) => {
        const statement = client.prepare(query.sql)
        if (!statement.bind) throw new Error("read session statement has no bind()")
        return statement.bind(...query.params)
      })
      const results = await sessionBatch.call(client, statements)
      const failed = results.findIndex((result) => result.success === false)
      if (failed !== -1) throw new Error(`read batch statement ${failed} failed`)
      return results.map((result) => (result.results ?? []) as BatchRows)
    }
  }
  return async (queries) =>
    queries.map((query) => client.prepare(query.sql).all(...query.params) as BatchRows)
}

/**
 * Anonymous storefront catalog reads only (`shop.catalog.*`): the same platform with the read
 * session as `db` and `batch`. Passed by the catalog handlers and by nothing else, so cart,
 * checkout, account and admin paths keep writing and reading through `db`. On self-host the read
 * handle is a second connection to the same database, so the results do not change.
 */
export function readOnlyPlatform(platform: Platform): Platform {
  return {
    ...platform,
    db: platform.readDb,
    batch: readBatch(platform.readDb, platform.batch),
  }
}

import type Database from "better-sqlite3"

/** D1 rejects a statement binding more than this many parameters (`too many SQL variables`). */
export const TEST_D1_MAX_PARAMS = 100

type AnyStatement = Database.Statement

function assertParams(source: string, params: readonly unknown[], max: number): void {
  if (params.length > max) {
    throw new Error(
      `too many SQL variables (D1 allows ${max} per statement, got ${params.length}): ${source}`,
    )
  }
}

/** Wraps a statement so every binding method checks the parameter count before delegating. */
function limitStatement(statement: AnyStatement, source: string, max: number): AnyStatement {
  return new Proxy(statement, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown
      if (typeof value !== "function") return value
      return (...args: unknown[]) => {
        assertParams(source, args, max)
        const result = (value as (...inner: unknown[]) => unknown).apply(target, args)
        // `raw()`, `pluck()` and `bind()` return a statement (sometimes the same object); keep the limit on it.
        if (prop === "raw" || prop === "pluck" || prop === "bind") {
          return limitStatement(result as AnyStatement, source, max)
        }
        return result
      }
    },
  }) as AnyStatement
}

/**
 * Test-only better-sqlite3 wrapper that mimics D1's per-statement bound-parameter limit: any
 * `prepare().run/all/get(...params)` with more than `max` params throws `too many SQL variables`.
 * Pass the wrapped connection to `sqlitePlatform` so a test fails wherever production D1 would.
 */
export function withD1ParamLimit(
  conn: Database.Database,
  max: number = TEST_D1_MAX_PARAMS,
): Database.Database {
  return new Proxy(conn, {
    get(target, prop) {
      if (prop === "prepare") {
        return (source: string) => limitStatement(target.prepare(source), source, max)
      }
      const value = Reflect.get(target, prop, target) as unknown
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value
    },
  }) as Database.Database
}

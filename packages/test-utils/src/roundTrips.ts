// Query round-trip counter over a `Platform` (performance §3 budget gates).
// Drizzle builders capture `db.session` when they are built; wrapping the session's `prepareQuery`
// (and the raw `run/all/get/values` entry points) counts one execution per query. `batch` and
// `atomic` are wrapped on the Platform itself, so a batch of many statements still counts as one trip.
type DrizzleSession = {
  prepareQuery: (...args: unknown[]) => unknown
  run: (...args: unknown[]) => unknown
  all: (...args: unknown[]) => unknown
  get: (...args: unknown[]) => unknown
  values: (...args: unknown[]) => unknown
}

type DrizzleDb = { session: DrizzleSession }

type CountedPlatform = {
  db: DrizzleDb
  readDb: DrizzleDb
  atomic: (...args: unknown[]) => unknown
  batch: (...args: unknown[]) => unknown
}

export type RoundTripCounter = {
  /** Round trips counted since the last `reset()`. */
  count(): number
  reset(): void
}

const COUNTED_SESSION_METHODS = new Set([
  "prepareQuery",
  "prepareOneTimeQuery",
  "run",
  "all",
  "get",
  "values",
])

function wrapSession(session: DrizzleSession, tick: () => void): DrizzleSession {
  return new Proxy(session, {
    get(target, prop) {
      const value = Reflect.get(target, prop)
      if (typeof value !== "function") return value
      if (typeof prop === "string" && COUNTED_SESSION_METHODS.has(prop)) {
        return (...args: unknown[]) => {
          tick()
          return value.apply(target, args)
        }
      }
      return value.bind(target)
    },
  })
}

function wrapDb(db: DrizzleDb, tick: () => void): DrizzleDb {
  const session = wrapSession(db.session, tick)
  // No binding on purpose: `db.select()` must see `this.session` through the proxy.
  // Relational `db.query.*` builders hold the original session and are not counted (unused by core).
  return new Proxy(db, {
    get(target, prop) {
      return prop === "session" ? session : Reflect.get(target, prop)
    },
  })
}

/**
 * Returns the same platform with `db`/`readDb` query executions, `batch` calls and `atomic` calls
 * each counted as one round trip.
 */
export function countRoundTrips<P extends object>(platform: P): P & RoundTripCounter {
  let total = 0
  const tick = () => {
    total += 1
  }
  const source = platform as unknown as CountedPlatform
  const db = wrapDb(source.db, tick)
  const readDb = wrapDb(source.readDb, tick)
  const reset = () => {
    total = 0
  }
  return new Proxy(platform, {
    get(target, prop, receiver) {
      if (prop === "db") return db
      if (prop === "readDb") return readDb
      if (prop === "atomic") {
        return (...args: unknown[]) => {
          tick()
          return source.atomic(...args)
        }
      }
      if (prop === "batch") {
        return (...args: unknown[]) => {
          tick()
          return source.batch(...args)
        }
      }
      if (prop === "count") return () => total
      if (prop === "reset") return reset
      return Reflect.get(target, prop, receiver)
    },
  }) as P & RoundTripCounter
}

/** Runs `fn` with the counted platform and fails when the number of round trips differs. */
export async function expectRoundTrips<P extends object, T>(
  platform: P,
  fn: (wrapped: P & RoundTripCounter) => Promise<T>,
  expected: number,
): Promise<T> {
  const wrapped = countRoundTrips(platform)
  const result = await fn(wrapped)
  const actual = wrapped.count()
  if (actual !== expected) {
    throw new Error(`expected ${expected} round trips, counted ${actual}`)
  }
  return result
}

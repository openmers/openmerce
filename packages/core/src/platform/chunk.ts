/**
 * D1 rejects a statement that binds more than 100 parameters (`too many SQL variables`);
 * SQLite on the Node target allows far more, so unbounded `inArray`/`notInArray`/`IN (...)`
 * lists written against SQLite break on D1. Measured on a real D1 database (2026-12-06):
 * 100 parameters pass, 101 fails. A batch of 5000 *statements* is accepted, so the limit is
 * per statement, not per batch.
 */
export const D1_MAX_PARAMS = 100

/**
 * Chunk size used for bound lists. Leaves room for the statement's other filters
 * (channel, status, currency, limit, ...) under `D1_MAX_PARAMS`.
 */
export const CHUNK = 80

/** Splits a list into chunks of at most `size` elements; the last chunk may be shorter. */
export function chunked<T>(list: readonly T[], size: number = CHUNK): T[][] {
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new RangeError(`chunk size must be a positive integer, got ${size}`)
  }
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/**
 * Runs `fn` once per chunk in order and concatenates the rows. An empty list runs `fn` zero
 * times, so call sites keep their "no query, empty result" behaviour. Sequential by default
 * because most call sites issue writes or share a transaction; pass `parallel` for independent
 * reads (`Promise.all`) when the caller does not depend on cross-chunk ordering.
 */
export async function inChunks<T, R>(
  list: readonly T[],
  fn: (chunk: T[]) => Promise<R[]>,
  options: { parallel?: boolean } = {},
): Promise<R[]> {
  const chunks = chunked(list)
  if (chunks.length === 0) return []
  if (options.parallel) {
    const groups = await Promise.all(chunks.map((chunk) => fn(chunk)))
    return groups.flat()
  }
  const out: R[] = []
  for (const chunk of chunks) out.push(...(await fn(chunk)))
  return out
}

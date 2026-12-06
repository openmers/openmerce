/**
 * Structural types for the Cloudflare bindings this adapter touches (`01-platform-arayuzu` §10).
 *
 * Only the members actually used are declared, so the adapter needs no Workers type package and stays
 * unit-testable in Node with fakes. Values arriving from `env` are cast to these at the entry point.
 */

/** Per-statement result metadata; `changes` is what `atomic()` reports back. */
export type D1Meta = {
  changes?: number
  last_row_id?: number
  duration?: number
  [key: string]: unknown
}

export type D1Result = {
  results?: unknown[]
  success?: boolean
  meta?: D1Meta
}

export type D1PreparedStatement = {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result & { results: T[] }>
  run(): Promise<D1Result>
  /** Rows as value arrays; Drizzle's D1 driver reads every query through this. */
  raw(options?: { columnNames?: boolean }): Promise<unknown[][]>
}

/**
 * The D1 surface shared by a database and a session. `batch` runs every statement in one implicit
 * transaction; D1 has no interactive transaction.
 */
export type D1Session = {
  prepare(query: string): D1PreparedStatement
  batch(statements: readonly D1PreparedStatement[]): Promise<D1Result[]>
  exec?(query: string): Promise<unknown>
  getBookmark?(): string | null
}

/**
 * D1 read-replication sessions (`withSession`). Absent on bindings where read replication is off or
 * on older runtimes; the adapter then reads from the primary handle instead.
 */
export type D1Binding = D1Session & {
  withSession?(constraint?: "first-primary" | "first-unconstrained"): D1Session
}

/** Every KV value here is JSON text written by `kv-cache.ts`. */
export type KvBinding = {
  get(key: string, type: "text"): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export type QueueBinding = {
  send(message: unknown): Promise<void>
}

/** `ctx.waitUntil` in the Workers request context. */
export type WaitUntil = (promise: Promise<unknown>) => void

/** Workers Rate Limiting binding (a single fixed-window counter per key). */
export type RateLimitBinding = {
  limit(input: { key: string }): Promise<{ success: boolean }>
}

/** `ctx` in a Worker request; only the members this adapter may call are declared. */
export type ExecutionContext = {
  waitUntil?(promise: Promise<unknown>): void
  passThroughOnException?(): void
}

/** Subset of R2's `httpMetadata` that the `Storage` port exposes. */
export type R2HttpMetadata = {
  contentType?: string
  cacheControl?: string
}

export type R2Object = {
  key: string
  size: number
  etag?: string
  /** Quoted ETag suitable for an `If-None-Match` response header. */
  httpEtag?: string
  httpMetadata?: R2HttpMetadata
}

export type R2ObjectBody = R2Object & { body: ReadableStream<Uint8Array> }

/** The R2 bucket surface behind `Storage`; the binding cannot presign URLs. */
export type R2Bucket = {
  put(
    key: string,
    value: ReadableStream<Uint8Array> | ArrayBuffer | ArrayBufferView | string,
    options?: { httpMetadata?: R2HttpMetadata },
  ): Promise<unknown>
  get(key: string): Promise<R2ObjectBody | null>
  delete(key: string | string[]): Promise<void>
  head(key: string): Promise<R2Object | null>
}

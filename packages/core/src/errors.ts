/**
 * One base for expected domain errors: every error carries a stable `code` and the HTTP
 * `status` that code maps to. The API layer translates these to `ORPCError` once.
 */
export abstract class DomainError<C extends string> extends Error {
  abstract readonly code: C
  /** HTTP status of this code, declared by the feature's status table. */
  readonly status: number
  /** Extra wire fields the API passes through (`CartError.field`, ...). */
  readonly data?: Record<string, unknown>

  protected constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message)
    this.name = new.target.name
    this.status = status
    this.data = data
  }
}

const statusByCode: Record<string, number> = {}

/**
 * Declares a feature's code→status table once. The tables are merged so the oRPC handlers
 * can resolve the HTTP status for every domain code (this oRPC version reads the status
 * from `errorStatusMap`, not from the error instance).
 */
export function registerDomainStatus<C extends string>(table: Record<C, number>): void {
  Object.assign(statusByCode, table)
}

/** Merged `code → status` map; the API spreads it into the oRPC handler's `errorStatusMap`. */
export function domainStatus(): Readonly<Record<string, number>> {
  return statusByCode
}

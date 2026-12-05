import { CatalogIndexError, DomainError } from "@openmers/core"
import { ORPCError } from "@orpc/server"

/**
 * Client-visible code aliases: core feature errors are more specific than the contract's
 * error set, so these keep the public `code` strings unchanged.
 */
const CODE_ALIASES: Record<string, string> = {
  PERSONALIZATION_NOT_ALLOWED: "INVALID_INPUT",
  PERSONALIZATION_INVALID: "INVALID_INPUT",
  PAYMENT_MISMATCH: "CONFLICT",
  AMOUNT_MISMATCH: "CONFLICT",
  NOT_SUPPORTED: "CONFLICT",
  INVALID_SIGNATURE: "INVALID_INPUT",
  UNKNOWN_EVENT: "INTERNAL",
  PAYMENT_NOT_FOUND: "INTERNAL",
  NOT_UPLOADED: "CONFLICT",
  IN_USE: "CONFLICT",
  INVALID_CHANNEL: "INVALID_INPUT",
}

export type MappedDomainError = ORPCError<string, unknown> & { readonly status: number }

/**
 * Translates one `DomainError` into an `ORPCError`, keeping its code (or contract alias),
 * message, status and data. Any other error is rethrown unchanged.
 */
export function toOrpcError(error: unknown): MappedDomainError {
  if (!(error instanceof DomainError)) throw error
  // Catalog reads report bad input as the contract's BAD_REQUEST, not INVALID_INPUT.
  const code =
    error instanceof CatalogIndexError ? "BAD_REQUEST" : (CODE_ALIASES[error.code] ?? error.code)
  return Object.assign(
    new ORPCError(code, {
      message: error.message,
      ...(error.data === undefined ? {} : { data: error.data }),
    }),
    // This oRPC version reads the HTTP status from the handler's `errorStatusMap`; the property
    // stays on the error so callers and tests can read the status the domain declared.
    { status: error.status },
  )
}

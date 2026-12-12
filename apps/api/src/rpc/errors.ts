import { RpcError } from "@openmers/contract"
import { CatalogIndexError, DomainError } from "@openmers/core"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { errorStatusMap } from "./base"

/** Error body of an RPC route: the code, message and optional data of the error. */
export type RpcErrorBody = { code: string; message: string; data?: unknown }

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
  REFUND_IN_FLIGHT: "INTERNAL",
  NOT_UPLOADED: "CONFLICT",
  IN_USE: "CONFLICT",
  INVALID_CHANNEL: "INVALID_INPUT",
}

/**
 * Translates one `DomainError` into an `RpcError`, keeping its code (or contract alias),
 * message, status and data. Any other error is rethrown unchanged.
 */
export function toRpcError(error: unknown): RpcError & { readonly status: number } {
  if (!(error instanceof DomainError)) throw error
  // Catalog reads report bad input as the contract's BAD_REQUEST, not INVALID_INPUT.
  const code =
    error instanceof CatalogIndexError ? "BAD_REQUEST" : (CODE_ALIASES[error.code] ?? error.code)
  return new RpcError(code, {
    message: error.message,
    status: error.status,
    ...(error.data === undefined ? {} : { data: error.data }),
  }) as RpcError & { readonly status: number }
}

function body(code: string, message: string, data?: unknown): RpcErrorBody {
  return data === undefined ? { code, message } : { code, message, data }
}

/**
 * `onError` of the RPC app: domain and typed errors keep their code, message, data and the status from
 * `errorStatusMap`; a malformed request (validator `HTTPException`) is a 400. Anything else is rethrown
 * so the shell logs it and answers a generic 500.
 */
export function rpcOnError(error: Error, c: Context): Response {
  if (error instanceof HTTPException && error.status === 400) {
    return c.json(body("BAD_REQUEST", error.message), 400)
  }
  const mapped = error instanceof DomainError ? toRpcError(error) : error
  if (!(mapped instanceof RpcError)) throw error
  // The shared map decides, an unlisted code is a 400.
  const status = (errorStatusMap[mapped.code] ?? 400) as ContentfulStatusCode
  return c.json(body(mapped.code, mapped.message, mapped.data), status)
}

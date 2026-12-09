import { DomainError } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { errorStatusMap } from "../orpc/base"
import { toOrpcError } from "../orpc/errors"

/** Error body of a migrated RPC route: the code, message and data the oRPC envelope carried. */
export type RpcErrorBody = { code: string; message: string; data?: unknown }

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
  const mapped = error instanceof DomainError ? toOrpcError(error) : error
  if (!(mapped instanceof ORPCError)) throw error
  // Same rule as the oRPC handler: the shared map decides, an unlisted code is a 400.
  const status = (errorStatusMap[mapped.code] ?? 400) as ContentfulStatusCode
  return c.json(body(mapped.code, mapped.message, mapped.data), status)
}

/** `NOT_FOUND` → `Not Found`: the message an error carries when none is given. */
function codeToMessage(code: string): string {
  return code
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ")
}

export type RpcErrorOptions = { message?: string; data?: unknown; status?: number; cause?: unknown }

/**
 * Typed RPC error shared by the API and its clients. The wire body is `{ code, message, data? }`; the
 * HTTP status comes from the server's status map, `status` here is informative (set by the client from
 * the response, or by the API from the domain error).
 */
export class RpcError extends Error {
  override readonly name = "RpcError"
  readonly code: string
  readonly data: unknown
  readonly status: number | undefined

  constructor(code: string, options: RpcErrorOptions = {}) {
    super(options.message ?? codeToMessage(code), { cause: options.cause })
    this.code = code
    this.data = options.data
    this.status = options.status
  }

  toJSON() {
    return { code: this.code, message: this.message, data: this.data }
  }
}

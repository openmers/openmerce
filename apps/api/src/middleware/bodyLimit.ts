import type { MiddlewareHandler } from "hono"
import { bodyLimit } from "hono/body-limit"
import type { AppEnv } from "../http/env"
import { apiError } from "../http/errors"
import { WEBHOOK_PREFIX } from "./csrfOrigin"

const KB = 1024
const MB = 1024 * KB

/**
 * Request body caps in bytes. Admin CSV imports send up to 1M characters inside JSON (up to ~3 MB of
 * UTF-8, more with escapes), and bulk upserts carry many items, so admin RPC gets the large budget.
 */
export const BODY_LIMITS = {
  hooks: 1 * MB,
  admin: 10 * MB,
  default: 256 * KB,
} as const

export function bodyLimitGroup(path: string): keyof typeof BODY_LIMITS {
  if (path.startsWith(WEBHOOK_PREFIX)) return "hooks"
  if (path.startsWith("/rpc/admin/")) return "admin"
  return "default"
}

/**
 * Rejects oversized bodies with 413 before any handler reads them (webhooks read the raw text before
 * the signature check). Trusts `content-length` when present, otherwise counts the streamed bytes.
 */
export function requestBodyLimit(): MiddlewareHandler<AppEnv> {
  const limiters = Object.fromEntries(
    Object.entries(BODY_LIMITS).map(([group, maxSize]) => [
      group,
      bodyLimit({ maxSize, onError: (c) => apiError(c, 413, "INVALID_INPUT") }),
    ]),
  ) as Record<keyof typeof BODY_LIMITS, MiddlewareHandler<AppEnv>>
  return (c, next) => limiters[bodyLimitGroup(c.req.path)](c, next)
}

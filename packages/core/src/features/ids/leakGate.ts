// Pure recursive scan of API payloads (roadmap 6.8, `03-veri-kurallari` §1):
// integer `id` / `*_id` values, ids with an unknown or unexpected prefix, and access tokens.
import { isPublicIdPrefix, TOKEN_PREFIXES } from "@openmers/db"

export type LeakReason = "numeric_id" | "wrong_prefix" | "token"

export type LeakViolation = {
  /** Dot path, arrays as `items[0]`; the empty string is the root value. */
  path: string
  reason: LeakReason
}

/** Key that is expected to hold a `public_id`: `id`, `*_id` or `*Id`. */
function isIdKey(key: string): boolean {
  return key === "id" || key.endsWith("_id") || key.endsWith("Id")
}

function prefixOf(value: string): string | null {
  const underscore = value.indexOf("_")
  return underscore < 1 ? null : value.slice(0, underscore + 1)
}

function expectedPrefix(expected: Record<string, string>, key: string): string | undefined {
  const raw = expected[key]
  if (raw === undefined) return undefined
  return raw.endsWith("_") ? raw : `${raw}_`
}

function isToken(value: string): boolean {
  return TOKEN_PREFIXES.some((prefix) => value.startsWith(prefix))
}

function join(path: string, key: string): string {
  return path ? `${path}.${key}` : key
}

/**
 * Walks `value` recursively and returns every identity leak. `expected` maps payload keys to the
 * `public_id` prefix they must carry (e.g. `{ customer_id: "cus_" }`); keys it does not name only
 * have to carry a prefix known to `PUBLIC_ID_PREFIXES`. An empty list means the payload is clean.
 */
export function leakGate(value: unknown, expected: Record<string, string> = {}): LeakViolation[] {
  const violations: LeakViolation[] = []
  const seen = new WeakSet<object>()

  const walk = (node: unknown, path: string, key: string | null): void => {
    if (typeof node === "string") {
      if (isToken(node)) {
        violations.push({ path, reason: "token" })
        return
      }
      if (key !== null && isIdKey(key)) {
        const prefix = prefixOf(node)
        const wanted = expectedPrefix(expected, key)
        const wrongPrefix =
          wanted !== undefined ? prefix !== wanted : !isPublicIdPrefix(prefix ?? "")
        if (wrongPrefix) violations.push({ path, reason: "wrong_prefix" })
      }
      return
    }
    if (typeof node === "number" && key !== null && isIdKey(key)) {
      violations.push({ path, reason: "numeric_id" })
      return
    }
    if (node === null || typeof node !== "object") return
    if (seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) {
      for (let index = 0; index < node.length; index++) {
        walk(node[index], `${path}[${index}]`, null)
      }
      return
    }
    for (const [childKey, child] of Object.entries(node)) {
      walk(child, join(path, childKey), childKey)
    }
  }

  walk(value, "", null)
  return violations
}

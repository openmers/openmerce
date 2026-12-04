import { z } from "zod"

// Constraints the target models reject in tool schemas (§8.2); the procedure's Zod input still validates
// every call before it runs, so dropping them here loses no safety.
const UNSUPPORTED = new Set(["$schema", "minLength", "maxLength", "minItems", "maxItems"])

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip)
  if (node === null || typeof node !== "object") return node
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED.has(key))
      .map(([key, value]) => [key, strip(value)]),
  )
}

/** JSON schema of a procedure's input as the model sees it; no input = empty object. */
export function toolParameters(input: unknown): Record<string, unknown> {
  if (!(input instanceof z.ZodType)) return { type: "object", properties: {} }
  return strip(z.toJSONSchema(input, { io: "input", unrepresentable: "any" })) as Record<
    string,
    unknown
  >
}

export const MAX_ROWS = 20
export const MAX_TEXT = 400

/** Keeps tool results small: arrays cut to `MAX_ROWS`, long strings shortened (§12). */
export function truncate(value: unknown): unknown {
  if (typeof value === "string") {
    return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}… [cut]` : value
  }
  if (Array.isArray(value)) {
    const head = value.slice(0, MAX_ROWS).map(truncate)
    return value.length > MAX_ROWS ? [...head, `… ${value.length - MAX_ROWS} more`] : head
  }
  if (value === null || typeof value !== "object") return value
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, truncate(v)]))
}

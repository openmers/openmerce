// Structured one-line JSON log (roadmap 57.1). Values that are strings pass through the text
// redactor, secret-named keys are blanked, and cycles or non-JSON values fall back instead of
// throwing. Deterministic for a given `now`, so tests can compare exact lines.
import { redactPersonal } from "./redact"

export type LogLevel = "debug" | "info" | "warn" | "error"

export type LogFields = Record<string, unknown>

export type LogLineInput = {
  level: LogLevel | (string & {})
  message: string
  error?: unknown
  fields?: LogFields
  now?: number | Date
}

const MAX_STACK_LINES = 8

const SECRET_KEYS = new Set([
  "authorization",
  "bearer",
  "cookie",
  "credential",
  "passphrase",
  "password",
  "passwd",
  "pwd",
  "secret",
  "session",
  "token",
])
const SECRET_COMPACT = new Set(["apikey", "privatekey"])

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])([0-9])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "")
}

/** Secret-named key: whole value goes, matching the audit mask's key rule without importing it. */
function isSecretKey(key: string): boolean {
  if (keyWords(key).some((word) => SECRET_KEYS.has(word))) return true
  return SECRET_COMPACT.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""))
}

function safeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value
  const kind = typeof value
  if (kind === "string") return redactPersonal(value as string)
  if (kind === "number" || kind === "boolean") return value
  if (kind === "bigint") return String(value)
  if (kind === "symbol" || kind === "function") return String(value)
  if (kind !== "object") return value
  const object = value as object
  if (seen.has(object)) return "[circular]"
  seen.add(object)
  if (Array.isArray(object)) return object.map((item) => safeValue(item, seen))
  if (object instanceof Date) return object.toISOString()
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(object)) {
    out[key] = isSecretKey(key) ? "[redacted]" : safeValue(item, seen)
  }
  return out
}

function sanitizeFields(fields: LogFields): Record<string, unknown> {
  const seen = new WeakSet<object>()
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    out[key] = isSecretKey(key) ? "[redacted]" : safeValue(value, seen)
  }
  return out
}

function stackOf(error: Error): string | undefined {
  if (typeof error.stack !== "string") return undefined
  return error.stack.split("\n").slice(0, MAX_STACK_LINES).map(redactPersonal).join("\n")
}

function errorOf(error: unknown): { name: string; message: string; stack?: string } {
  const err = error instanceof Error ? error : new Error(String(error))
  return { name: err.name, message: redactPersonal(err.message), stack: stackOf(err) }
}

function isoOf(now: number | Date): string {
  return new Date(now).toISOString()
}

function fallback(ts: string, level: string, message: string): string {
  return JSON.stringify({
    ts,
    level,
    msg: redactPersonal(message),
    err: { name: "SerializationError", message: "log fields could not be serialized" },
  })
}

/** One JSON line; `fields` are spread last as the input shape documents. Never throws. */
export function formatLogLine(input: LogLineInput): string {
  const ts = isoOf(input.now ?? Date.now())
  try {
    const line: Record<string, unknown> = {
      ts,
      level: input.level,
      msg: redactPersonal(input.message),
    }
    if (input.error !== undefined) line.err = errorOf(input.error)
    if (input.fields !== undefined) Object.assign(line, sanitizeFields(input.fields))
    return JSON.stringify(line)
  } catch {
    return fallback(ts, input.level, input.message)
  }
}

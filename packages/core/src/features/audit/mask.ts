// Audit masking (06-guvenlik-ve-yetki "Audit log"): before/after summaries never hold a secret or
// unmasked personal data. The rule is key-name based, so it is pure and easy to test; values are
// not pattern-scanned (a customer name in a free-text field is not detected).

/** What the value is replaced with when nothing of it may be kept. */
export const REDACTED = "***"

type MaskKind = "secret" | "email" | "phone"

// Whole value goes: credentials and session material.
const SECRET_WORDS = new Set([
  "authorization",
  "bearer",
  "cookie",
  "credential",
  "otp",
  "passphrase",
  "password",
  "passwd",
  "pwd",
  "secret",
  "session",
  "token",
])

// Key name without separators, for names whose parts are too generic on their own.
const SECRET_COMPACT = new Set(["apikey", "privatekey"])

const EMAIL_WORDS = new Set(["email", "eposta", "mail"])
const PHONE_WORDS = new Set(["cell", "gsm", "mobile", "phone", "tel", "telefon", "telephone"])

// `undefined` field of the row is left out of the chain anyway; depth stops a cycle from hanging.
const MAX_DEPTH = 12

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])([0-9])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "")
}

/** Which masking a key name asks for; `undefined` means the value is kept as is. */
export function maskKindOf(key: string): MaskKind | undefined {
  const words = keyWords(key)
  for (const word of words) {
    if (SECRET_WORDS.has(word)) return "secret"
    if (EMAIL_WORDS.has(word)) return "email"
    if (PHONE_WORDS.has(word)) return "phone"
  }
  const compact = key.toLowerCase().replace(/[^a-z0-9]/g, "")
  if (SECRET_COMPACT.has(compact)) return "secret"
  return undefined
}

/** `ali@example.com` -> `a***@example.com`; a value that does not look like an address is redacted. */
export function maskEmail(value: string): string {
  const at = value.lastIndexOf("@")
  if (at <= 0 || at === value.length - 1) return REDACTED
  return `${value[0]}***${value.slice(at)}`
}

/** Keeps the last two digits only: `+90 555 123 45 67` -> `*******67`. */
export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "")
  if (digits.length < 4) return REDACTED
  return `${"*".repeat(Math.min(digits.length - 2, 6))}${digits.slice(-2)}`
}

function partial(kind: "email" | "phone", value: unknown): unknown {
  if (typeof value !== "string" && typeof value !== "number") return REDACTED
  const text = String(value)
  return kind === "email" ? maskEmail(text) : maskPhone(text)
}

function maskValue(key: string, value: unknown, depth: number, seen: WeakSet<object>): unknown {
  const kind = maskKindOf(key)
  if (kind === "secret") return REDACTED
  if (kind !== undefined) return partial(kind, value)
  return maskDeep(value, depth + 1, seen)
}

function maskDeep(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined || typeof value !== "object") return value
  if (depth > MAX_DEPTH || seen.has(value)) return REDACTED
  seen.add(value)
  if (Array.isArray(value)) return value.map((item) => maskDeep(item, depth + 1, seen))
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = maskValue(key, item, depth, seen)
  }
  return out
}

/**
 * Copy of an audit `before`/`after` JSON with secrets and personal data masked, recursively.
 * Objects and arrays are copied; primitives are kept unless their key asks for masking.
 */
export function maskAuditValue(value: unknown): unknown {
  return maskDeep(value, 0, new WeakSet())
}

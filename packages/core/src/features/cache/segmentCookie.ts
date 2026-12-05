/**
 * Signed segment cookie (`05-onbellek.md` §"Segment anahtarı"): a channel that requires login carries
 * the B2B segment in a cookie. Only the signature protects it — an unsigned, tampered or expired cookie
 * verifies to `null`, and the caller falls back to the anonymous segment built from the channel.
 *
 * Web Crypto only (Workers and Node); no `node:*` import.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const VERSION = 1

export type SegmentCookieOptions = {
  /** HMAC secret; rotating it invalidates every existing cookie. */
  secret: string
  /** Epoch ms; injectable for tests. */
  now?: number
  /** Optional lifetime in ms; the cookie carries no expiry when omitted. */
  ttlMs?: number
}

type Payload = { v: number; s: string; exp?: number }

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function base64UrlDecode(value: string): Uint8Array | null {
  if (value.length === 0 || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  const padded = value.replaceAll("-", "+").replaceAll("_", "/")
  const remainder = padded.length % 4
  if (remainder === 1) return null
  try {
    const binary = atob(padded + "=".repeat((4 - remainder) % 4))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
    return bytes
  } catch {
    return null
  }
}

async function hmac(secret: string, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data))
}

/** Compares two byte arrays without an early exit on the first difference. */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let difference = 0
  for (let index = 0; index < a.length; index++) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0)
  }
  return difference === 0
}

function decodePayload(encoded: string): Payload | null {
  const bytes = base64UrlDecode(encoded)
  if (!bytes) return null
  try {
    const parsed: unknown = JSON.parse(decoder.decode(bytes))
    if (typeof parsed !== "object" || parsed === null) return null
    const payload = parsed as Partial<Payload>
    if (payload.v !== VERSION || typeof payload.s !== "string" || payload.s.trim() === "") {
      return null
    }
    if (
      payload.exp !== undefined &&
      (!Number.isSafeInteger(payload.exp) || (payload.exp as number) <= 0)
    ) {
      return null
    }
    return { v: VERSION, s: payload.s, ...(payload.exp !== undefined ? { exp: payload.exp } : {}) }
  } catch {
    return null
  }
}

/** Signs a segment key into a cookie value: `base64url(payload).base64url(hmac)`. */
export async function signSegmentCookie(
  segment: string,
  options: SegmentCookieOptions,
): Promise<string> {
  if (segment.trim().length === 0) throw new RangeError("segment cannot be empty")
  if (options.secret.length === 0) throw new RangeError("secret cannot be empty")
  if (options.ttlMs !== undefined && (!Number.isSafeInteger(options.ttlMs) || options.ttlMs <= 0)) {
    throw new RangeError("ttlMs must be a positive integer")
  }
  const issuedAt = options.now ?? Date.now()
  const payload: Payload = {
    v: VERSION,
    s: segment,
    ...(options.ttlMs !== undefined ? { exp: issuedAt + options.ttlMs } : {}),
  }
  const encoded = base64UrlEncode(encoder.encode(JSON.stringify(payload)))
  const signature = await hmac(options.secret, encoder.encode(encoded))
  return `${encoded}.${base64UrlEncode(signature)}`
}

/** Returns the segment, or `null` when the cookie is missing, tampered with, expired or malformed. */
export async function verifySegmentCookie(
  value: string | undefined,
  options: SegmentCookieOptions,
): Promise<string | null> {
  if (!value || options.secret.length === 0) return null
  const parts = value.split(".")
  if (parts.length !== 2) return null
  const [encoded, signaturePart] = parts
  if (!encoded || !signaturePart) return null

  const expected = await hmac(options.secret, encoder.encode(encoded))
  const actual = base64UrlDecode(signaturePart)
  if (!actual || !constantTimeEqual(actual, expected)) return null

  const payload = decodePayload(encoded)
  if (!payload) return null
  const now = options.now ?? Date.now()
  if (payload.exp !== undefined && payload.exp <= now) return null
  return payload.s
}

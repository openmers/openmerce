import { constantTimeEqual } from "../../secrets/crypto"

// Webhook signing (04-genisletme/03 §4, 05 §13): HMAC-SHA256(secret, `t.body`), Web Crypto only.
// The event id doubles as the idempotency key for the app.

export const SIGNATURE_HEADER = "X-OpenMers-Signature"
export const EVENT_HEADER = "X-OpenMers-Event"
export const EVENT_ID_HEADER = "X-OpenMers-Event-Id"

const encoder = new TextEncoder()

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)))
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export type SignedWebhook = {
  /** `t=<unix seconds>,v1=<hex>`; the only form of the signature that crosses the wire. */
  header: string
  timestamp: number
}

/** `now` is epoch ms (platform clock); the header carries whole seconds. */
export async function signPayload(
  secret: string,
  body: string,
  now: number,
): Promise<SignedWebhook> {
  const timestamp = Math.floor(now / 1000)
  const hex = await hmacHex(secret, `${timestamp}.${body}`)
  return { header: `t=${timestamp},v1=${hex}`, timestamp }
}

export type ParsedSignature = { timestamp: number; signatures: string[] }

export function parseSignatureHeader(header: string): ParsedSignature | null {
  let timestamp: number | undefined
  const signatures: string[] = []
  for (const part of header.split(",")) {
    const index = part.indexOf("=")
    if (index < 1) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (key === "t" && /^\d{1,12}$/.test(value)) timestamp = Number(value)
    else if (key === "v1" && /^[0-9a-f]{64}$/i.test(value)) signatures.push(value.toLowerCase())
  }
  if (timestamp === undefined || signatures.length === 0) return null
  return { timestamp, signatures }
}

/**
 * Verifies a delivered signature (app-side equivalent lands in `@openmers/app-sdk`). `now` is epoch ms;
 * `toleranceS` defaults to 300 (05 §13). Comparison is constant-time, including the length check.
 */
export async function verifySignature(
  header: string,
  body: string,
  secret: string,
  now: number,
  toleranceS = 300,
): Promise<boolean> {
  const parsed = parseSignatureHeader(header)
  if (!parsed) return false
  const nowSeconds = Math.floor(now / 1000)
  if (Math.abs(nowSeconds - parsed.timestamp) > toleranceS) return false
  const expected = await hmacHex(secret, `${parsed.timestamp}.${body}`)
  let matched = false
  for (const candidate of parsed.signatures) {
    // Do not short-circuit: every candidate costs one comparison.
    matched = (await constantTimeEqual(candidate, expected)) || matched
  }
  return matched
}

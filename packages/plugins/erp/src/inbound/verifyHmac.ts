export const ERP_SIGNATURE_WINDOW_SECONDS = 300

/**
 * Verifies `hex(HMAC-SHA256(secret, "<timestamp>.<body>"))` in constant time; the timestamp
 * (unix seconds) must be within the window so a captured request cannot be replayed later.
 */
export async function verifyErpHmac(input: {
  secret: string
  body: string
  timestamp: string
  signature: string
  nowSeconds: number
}): Promise<boolean> {
  const ts = Number(input.timestamp)
  if (!Number.isInteger(ts) || Math.abs(input.nowSeconds - ts) > ERP_SIGNATURE_WINDOW_SECONDS)
    return false
  if (!/^[0-9a-f]{64}$/i.test(input.signature)) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(input.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const expected = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(`${input.timestamp}.${input.body}`)),
  )
  let diff = 0
  expected.forEach((byte, i) => {
    diff |= byte ^ Number.parseInt(input.signature.slice(i * 2, i * 2 + 2), 16)
  })
  return diff === 0
}

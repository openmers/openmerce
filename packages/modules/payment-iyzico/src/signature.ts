/**
 * iyzico `IYZWSv2` request signing and webhook (`X-IYZ-SIGNATURE-V3`) verification.
 * Web Crypto only, so the same code runs on Node and Cloudflare Workers.
 *
 * Request signature: hex HMAC-SHA256 over `randomKey + uriPath + body` under the secret key.
 * Header value: `IYZWSv2 ` + base64(`apiKey:<key>&randomKey:<rnd>&signature:<hex>`).
 * https://docs.iyzico.com/en/getting-started/preliminaries/authentication/hmacsha256-auth
 */
const encoder = new TextEncoder()

const HEX_BYTE = /^[0-9a-f]{2}$/i

function toHex(bytes: Uint8Array): string {
  let out = ""
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0")
  return out
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0) return null
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    const pair = hex.slice(i * 2, i * 2 + 2)
    if (!HEX_BYTE.test(pair)) return null
    bytes[i] = Number.parseInt(pair, 16)
  }
  return bytes
}

async function hmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  )
}

/** A fresh 8-byte hex nonce; sent as `x-iyzi-rnd` and mixed into the signature. */
export function newRandomKey(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return toHex(bytes)
}

/** Hex HMAC-SHA256 of `message` under `secret`. */
export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await hmacKey(secret, "sign")
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message))
  return toHex(new Uint8Array(signature))
}

/** Builds the two signed headers iyzico expects on every outbound request. */
export async function authorizationHeaders(
  apiKey: string,
  secretKey: string,
  uriPath: string,
  body: string,
  randomKey: string = newRandomKey(),
): Promise<{ authorization: string; randomKey: string }> {
  const signature = await hmacHex(secretKey, randomKey + uriPath + body)
  const plain = `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`
  // The payload is ASCII (api key, hex nonce, hex signature).
  return { authorization: `IYZWSv2 ${btoa(plain)}`, randomKey }
}

/**
 * Verifies a webhook body against `X-IYZ-SIGNATURE-V3` in constant time. The caller builds the
 * signed string with the exact field order iyzico documents for the payload format.
 */
export async function verifyHmacHex(
  secretKey: string,
  signedString: string,
  signatureHex: string,
): Promise<boolean> {
  const signature = fromHex(signatureHex)
  if (!signature) return false
  const key = await hmacKey(secretKey, "verify")
  return crypto.subtle.verify("HMAC", key, signature, encoder.encode(signedString))
}

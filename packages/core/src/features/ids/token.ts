// Access-token helper (03-veri-kurallari: only the SHA-256 digest is stored). Web Crypto only —
// `packages/core` must not import `node:*`. `crypto`/`btoa` exist in Workers and Node 18+.

const TOKEN_BYTES = 32
const encoder = new TextEncoder()

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function base64url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

/** `prefix` + 32 random bytes as base64url; the plain token is shown once, never stored. */
export function generateToken(prefix: string): string {
  return `${prefix}${base64url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))}`
}

/** SHA-256 hex digest of a token; this is the only form written to the database. */
export async function hashToken(token: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))))
}

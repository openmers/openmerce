// App API tokens (`oma_`, 08-kimlik-dogrulama §6 / 01-cekirdek-isletme `app_installations`):
// the plain token is returned once; only its SHA-256 hex digest is written.

const TOKEN_BYTES = 32
const PREFIX_BODY = 6
const encoder = new TextEncoder()

export type NewAppToken = {
  token: string
  /** `oma_` + the first 6 token characters, for display in the admin list. */
  prefix: string
  hash: string
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function base64url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

/** SHA-256 hex digest of an app token; the only form ever stored. */
export async function hashAppToken(token: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))))
}

/** Generates ≥32 random bytes, base64url; `token` is shown once, `hash` is stored. */
export async function newAppToken(): Promise<NewAppToken> {
  const token = `oma_${base64url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))}`
  return {
    token,
    prefix: token.slice(0, "oma_".length + PREFIX_BODY),
    hash: await hashAppToken(token),
  }
}

import { generateToken, hashToken } from "../ids/token"

// App API tokens (`oma_`, 08-kimlik-dogrulama §6 / 01-cekirdek-isletme `app_installations`):
// the plain token is returned once; only its SHA-256 hex digest is written.

const PREFIX_BODY = 6

export type NewAppToken = {
  token: string
  /** `oma_` + the first 6 token characters, for display in the admin list. */
  prefix: string
  hash: string
}

/** SHA-256 hex digest of an app token; the only form ever stored. */
export function hashAppToken(token: string): Promise<string> {
  return hashToken(token)
}

/** Generates ≥32 random bytes, base64url; `token` is shown once, `hash` is stored. */
export async function newAppToken(): Promise<NewAppToken> {
  const token = generateToken("oma_")
  return {
    token,
    prefix: token.slice(0, "oma_".length + PREFIX_BODY),
    hash: await hashToken(token),
  }
}

import type { Platform } from "../../../platform"
import { hasSecret, type SecretRef, setSecret, useSecret } from "../../secrets"
import { AppError } from "../types"

// Short-lived ES256 (P-256) session token for embedded app UIs (04-genisletme/03 §7, §12.2).
// Web Crypto only: the key pair is generated on first use and stored in the vault as a private JWK.

const KEY_REF: SecretRef = { scope: "global", scopeId: 0, key: "apps.jwt_signing_key" }
const JWKS_ALG = "ES256"
const DEFAULT_TTL_SECONDS = 60
/** JWT NumericDate has second precision; accept 5 seconds of clock skew on expiry. */
const CLOCK_SKEW_SECONDS = 5
const encoder = new TextEncoder()

export type AppSessionClaims = {
  iss: string
  aud: string
  sub: string
  iat: number
  exp: number
  jti: string
}

export type SignAppSessionInput = {
  issuer: string
  appPublicId: string
  adminPublicId: string
  now: number
  ttlSeconds?: number
}

export type SignedAppSession = { token: string; expiresAt: number; kid: string }

export type Jwks = {
  keys: (JsonWebKey & { kid: string; alg: typeof JWKS_ALG; use: "sig" })[]
}

type KeyMaterial = { privateKey: CryptoKey; publicJwk: JsonWebKey; kid: string }

function invalid(): AppError {
  return new AppError("INVALID_APP_SESSION", "geçersiz uygulama oturum jetonu")
}

function base64url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

function encodeJson(value: unknown): string {
  return base64url(encoder.encode(JSON.stringify(value)))
}

function decodeJson(value: string): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64url(value)))
}

function publicJwkOf(jwk: JsonWebKey): JsonWebKey {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) throw invalid()
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y }
}

/** RFC 7638 JWK thumbprint over the required EC members in lexicographic order. */
async function keyThumbprint(jwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(canonical))
  return base64url(new Uint8Array(digest))
}

async function material(jwk: JsonWebKey): Promise<KeyMaterial> {
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  )
  const publicJwk = publicJwkOf(jwk)
  return { privateKey, publicJwk, kid: await keyThumbprint(publicJwk) }
}

async function readStoredJwk(p: Pick<Platform, "db" | "secrets">): Promise<JsonWebKey | null> {
  if (!(await hasSecret(p, KEY_REF))) return null
  return useSecret(p, KEY_REF, (value) => JSON.parse(value) as JsonWebKey)
}

/** Loads the signing key, generating and vaulting it on first use. */
async function signingMaterial(
  p: Pick<Platform, "db" | "atomic" | "secrets">,
  now: number,
): Promise<KeyMaterial> {
  const stored = await readStoredJwk(p)
  if (stored) return material(stored)
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey)
  await setSecret(p, KEY_REF, JSON.stringify(privateJwk), now, { type: "system" })
  // Two first calls can race; re-read so both sign with whichever key was stored last.
  return material((await readStoredJwk(p)) ?? privateJwk)
}

/** Signs a 60-second session token; `iat`/`exp` are seconds, `expiresAt` is epoch ms. */
export async function signAppSessionJwt(
  p: Pick<Platform, "db" | "atomic" | "secrets">,
  input: SignAppSessionInput,
): Promise<SignedAppSession> {
  const key = await signingMaterial(p, input.now)
  const iat = Math.floor(input.now / 1000)
  const exp = iat + (input.ttlSeconds ?? DEFAULT_TTL_SECONDS)
  const claims: AppSessionClaims = {
    iss: input.issuer,
    aud: input.appPublicId,
    sub: input.adminPublicId,
    iat,
    exp,
    jti: crypto.randomUUID(),
  }
  const signingInput = `${encodeJson({ alg: JWKS_ALG, typ: "JWT", kid: key.kid })}.${encodeJson(claims)}`
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    encoder.encode(signingInput),
  )
  return {
    token: `${signingInput}.${base64url(new Uint8Array(signature))}`,
    expiresAt: exp * 1000,
    kid: key.kid,
  }
}

function parseClaims(value: unknown): AppSessionClaims {
  const c = value as Partial<AppSessionClaims> | null
  if (
    !c ||
    typeof c.iss !== "string" ||
    typeof c.aud !== "string" ||
    typeof c.sub !== "string" ||
    typeof c.jti !== "string" ||
    typeof c.iat !== "number" ||
    typeof c.exp !== "number"
  ) {
    throw invalid()
  }
  return { iss: c.iss, aud: c.aud, sub: c.sub, iat: c.iat, exp: c.exp, jti: c.jti }
}

/**
 * Verifies signature, `aud`, `iss` and expiry. Rejects a token whose `kid` does not match the
 * current key, so a rotated key invalidates old tokens immediately.
 */
export async function verifyAppSessionJwt(
  p: Pick<Platform, "db" | "secrets">,
  token: string,
  opts: { audience: string; issuer: string; now: number },
): Promise<AppSessionClaims> {
  const parts = token.split(".")
  if (parts.length !== 3) throw invalid()
  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string]

  let header: { alg?: unknown; kid?: unknown }
  let claims: AppSessionClaims
  let signature: Uint8Array<ArrayBuffer>
  try {
    header = decodeJson(encodedHeader) as typeof header
    claims = parseClaims(decodeJson(encodedPayload))
    signature = fromBase64url(encodedSignature)
  } catch (error) {
    if (error instanceof AppError) throw error
    throw invalid()
  }
  if (header.alg !== JWKS_ALG || typeof header.kid !== "string") throw invalid()

  const stored = await readStoredJwk(p)
  if (!stored) throw invalid()
  const publicJwk = publicJwkOf(stored)
  if (header.kid !== (await keyThumbprint(publicJwk))) throw invalid()
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    publicJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  )
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    signature,
    encoder.encode(`${encodedHeader}.${encodedPayload}`),
  )
  if (!valid) throw invalid()
  if (claims.aud !== opts.audience) throw invalid()
  if (claims.iss !== opts.issuer) throw invalid()
  if (claims.exp + CLOCK_SKEW_SECONDS < Math.floor(opts.now / 1000)) throw invalid()
  return claims
}

/** Public JWK set for iframe hosts; the key is created on first use (sign or this call). */
export async function jwks(
  p: Pick<Platform, "db" | "atomic" | "secrets">,
  now: number,
): Promise<Jwks> {
  const key = await signingMaterial(p, now)
  return { keys: [{ ...key.publicJwk, kid: key.kid, alg: JWKS_ALG, use: "sig" }] }
}

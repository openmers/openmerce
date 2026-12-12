import { openTestDb } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { setSecret } from "../../secrets"
import { jwks, signAppSessionJwt, verifyAppSessionJwt } from "./appSessionJwt"

const NOW = 1_700_000_000_000
const ISSUER = "https://shop.test"
const OPTS = { audience: "app_abc", issuer: ISSUER, now: NOW }

// JWT signing needs an awake vault; the shared test platform has none.
const platform = () => ({ ...sqlitePlatform(openTestDb()), secrets: { kek: "test-kek" } })

const sign = (p: ReturnType<typeof platform>, ttlSeconds?: number) =>
  signAppSessionJwt(p, {
    issuer: ISSUER,
    appPublicId: "app_abc",
    adminPublicId: "adm_abc",
    now: NOW,
    ttlSeconds,
  })

const b64url = (text: string) =>
  btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
const unb64url = (value: string) => atob(value.replaceAll("-", "+").replaceAll("_", "/"))

function patchHeader(token: string, patch: Record<string, unknown>): string {
  const [header, payload, signature] = token.split(".") as [string, string, string]
  return `${b64url(JSON.stringify({ ...JSON.parse(unb64url(header)), ...patch }))}.${payload}.${signature}`
}

const invalid = { code: "INVALID_APP_SESSION" }

describe("signAppSessionJwt / verifyAppSessionJwt", () => {
  it("round-trips the claims with an ES256 header carrying the kid", async () => {
    const p = platform()
    const signed = await sign(p)
    const [header] = signed.token.split(".") as [string]
    expect(JSON.parse(unb64url(header))).toEqual({ alg: "ES256", typ: "JWT", kid: signed.kid })

    const claims = await verifyAppSessionJwt(p, signed.token, OPTS)
    expect(claims).toMatchObject({ iss: ISSUER, aud: "app_abc", sub: "adm_abc" })
    expect(claims.jti).toMatch(/^[0-9a-f-]{36}$/)
    expect(signed.expiresAt).toBe((Math.floor(NOW / 1000) + 60) * 1000)
  })

  it("reuses the stored key and gives every token its own jti", async () => {
    const p = platform()
    const a = await sign(p)
    const b = await sign(p)
    expect(b.kid).toBe(a.kid)
    const [ca, cb] = await Promise.all([
      verifyAppSessionJwt(p, a.token, OPTS),
      verifyAppSessionJwt(p, b.token, OPTS),
    ])
    expect(ca.jti).not.toBe(cb.jti)
  })

  it("honours a custom ttl and rejects the token once it and the skew have passed", async () => {
    const p = platform()
    const signed = await sign(p, 10)
    expect(signed.expiresAt).toBe((Math.floor(NOW / 1000) + 10) * 1000)
    await expect(
      verifyAppSessionJwt(p, signed.token, { ...OPTS, now: NOW + 15_000 }),
    ).resolves.toMatchObject({ aud: "app_abc" })
    await expect(
      verifyAppSessionJwt(p, signed.token, { ...OPTS, now: NOW + 16_000 }),
    ).rejects.toMatchObject(invalid)
  })

  it("rejects a token whose kid is not the current key", async () => {
    const p = platform()
    const signed = await sign(p)
    await expect(
      verifyAppSessionJwt(p, patchHeader(signed.token, { kid: "other-kid" }), OPTS),
    ).rejects.toMatchObject(invalid)
    await expect(
      verifyAppSessionJwt(p, patchHeader(signed.token, { kid: 1 }), OPTS),
    ).rejects.toMatchObject(invalid)
  })

  it("rejects old tokens after the signing key is rotated", async () => {
    const p = platform()
    const signed = await sign(p)
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair
    const fresh = await crypto.subtle.exportKey("jwk", pair.privateKey)
    await setSecret(
      p,
      { scope: "global", scopeId: 0, key: "apps.jwt_signing_key" },
      JSON.stringify(fresh),
      NOW,
      { type: "system" },
    )

    await expect(verifyAppSessionJwt(p, signed.token, OPTS)).rejects.toMatchObject(invalid)
    const next = await sign(p)
    expect(next.kid).not.toBe(signed.kid)
    await expect(verifyAppSessionJwt(p, next.token, OPTS)).resolves.toMatchObject({
      sub: "adm_abc",
    })
  })

  it("rejects a tampered or foreign signature", async () => {
    const p = platform()
    const signed = await sign(p)
    const [header, payload, signature] = signed.token.split(".") as [string, string, string]
    const flipped = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`
    await expect(
      verifyAppSessionJwt(p, `${header}.${payload}.${flipped}`, OPTS),
    ).rejects.toMatchObject(invalid)

    // A different store's key signs a token with a different kid and signature.
    const foreign = await sign(platform())
    await expect(verifyAppSessionJwt(p, foreign.token, OPTS)).rejects.toMatchObject(invalid)
    const [, , foreignSig] = foreign.token.split(".") as [string, string, string]
    await expect(
      verifyAppSessionJwt(p, `${header}.${payload}.${foreignSig}`, OPTS),
    ).rejects.toMatchObject(invalid)
  })

  it("rejects an unexpected audience or issuer", async () => {
    const p = platform()
    const signed = await sign(p)
    await expect(
      verifyAppSessionJwt(p, signed.token, { ...OPTS, audience: "app_other" }),
    ).rejects.toMatchObject(invalid)
    await expect(
      verifyAppSessionJwt(p, signed.token, { ...OPTS, issuer: "https://evil.test" }),
    ).rejects.toMatchObject(invalid)
  })

  it("rejects a non-ES256 alg and malformed tokens", async () => {
    const p = platform()
    const signed = await sign(p)
    await expect(
      verifyAppSessionJwt(p, patchHeader(signed.token, { alg: "none" }), OPTS),
    ).rejects.toMatchObject(invalid)
    for (const token of [
      "",
      "a.b",
      "a.b.c.d",
      "!!!.!!!.!!!",
      `${b64url("{}")}.${b64url("{}")}.x`,
    ]) {
      await expect(verifyAppSessionJwt(p, token, OPTS)).rejects.toMatchObject(invalid)
    }
  })

  it("rejects every token while no signing key exists", async () => {
    const signed = await sign(platform())
    await expect(verifyAppSessionJwt(platform(), signed.token, OPTS)).rejects.toMatchObject(invalid)
  })
})

describe("jwks", () => {
  it("publishes only the public P-256 key under the signing kid", async () => {
    const p = platform()
    const set = await jwks(p, NOW)
    expect(set.keys).toHaveLength(1)
    const [key] = set.keys
    expect(Object.keys(key ?? {}).sort()).toEqual(["alg", "crv", "kid", "kty", "use", "x", "y"])
    expect(key).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" })

    // The key created by jwks is the one later tokens are signed with.
    const signed = await sign(p)
    expect(signed.kid).toBe(key?.kid)
    expect(await jwks(p, NOW + 1)).toEqual(set)
  })

  it("verifies a token with the published key alone", async () => {
    const p = platform()
    const signed = await sign(p)
    const [key] = (await jwks(p, NOW)).keys
    const { kid: _kid, alg: _alg, use: _use, ...publicJwk } = key ?? ({} as never)
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      publicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    )
    const [header, payload, signature] = signed.token.split(".") as [string, string, string]
    const sig = Uint8Array.from(unb64url(signature), (c) => c.charCodeAt(0))
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      sig,
      new TextEncoder().encode(`${header}.${payload}`),
    )
    expect(ok).toBe(true)
  })
})

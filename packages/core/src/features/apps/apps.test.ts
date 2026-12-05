import { appInstallations } from "@openmers/db"
import { openTestDb } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import {
  appByToken,
  hashAppToken,
  installPrivateApp,
  jwks,
  signAppSessionJwt,
  uninstallApp,
  verifyAppSessionJwt,
} from "./index"

const NOW = 1_700_000_000_000
const ADMIN_ID = 1

function platform() {
  const conn = openTestDb()
  conn
    .prepare(
      `INSERT INTO admin_users (id, public_id, name, email, status, created_at, updated_at)
       VALUES (?, 'adm_test000001', 'Admin', 'admin@example.com', 'active', ?, ?)`,
    )
    .run(ADMIN_ID, NOW, NOW)
  const p = sqlitePlatform(conn)
  // JWT signing needs an awake vault; the shared test platform has none.
  return { ...p, secrets: { kek: "test-kek" } }
}

function tamperPayload(token: string, patch: Record<string, unknown>): string {
  const [header, payload, signature] = token.split(".") as [string, string, string]
  const claims = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")))
  const bytes = new TextEncoder().encode(JSON.stringify({ ...claims, ...patch }))
  const encoded = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")
  return `${header}.${encoded}.${signature}`
}

describe("app tokens and private install", () => {
  it("stores only the hash; the plain token comes back once", async () => {
    const p = platform()
    const { app, token } = await installPrivateApp(
      p,
      { name: "Loyalty", permissions: ["orders:read"], installedByAdminId: ADMIN_ID },
      NOW,
    )

    expect(token).toMatch(/^oma_/)
    expect(app.status).toBe("active")
    expect(app.kind).toBe("private")
    expect(app.appKey).toBe(`private.${app.publicId}`)
    expect(app.tokenHash).toBe(await hashAppToken(token))
    expect(app.tokenPrefix).toBe(token.slice(0, 10))

    const [row] = await p.db
      .select()
      .from(appInstallations)
      .where(eq(appInstallations.publicId, app.publicId))
    expect(JSON.stringify(row)).not.toContain(token)
    expect(await appByToken(p, token)).toMatchObject({ publicId: app.publicId })
  })

  it("rejects unknown permissions and writes nothing", async () => {
    const p = platform()
    await expect(
      installPrivateApp(
        p,
        { name: "Bad", permissions: ["loyalty:write"], installedByAdminId: ADMIN_ID },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "UNKNOWN_PERMISSION" })
    expect(await p.db.select().from(appInstallations)).toHaveLength(0)
  })

  it("an uninstalled app's token stops working and the second uninstall is a no-op", async () => {
    const p = platform()
    const { app, token } = await installPrivateApp(
      p,
      { name: "Loyalty", permissions: [], installedByAdminId: ADMIN_ID },
      NOW,
    )

    expect(await uninstallApp(p, { publicId: app.publicId, adminUserId: ADMIN_ID }, NOW)).toBe(true)
    expect(await appByToken(p, token)).toBeNull()
    expect(await uninstallApp(p, { publicId: app.publicId, adminUserId: ADMIN_ID }, NOW)).toBe(
      false,
    )
  })
})

describe("app session JWT", () => {
  it("round-trips ES256 claims and publishes the same kid in JWKS", async () => {
    const p = platform()
    const signed = await signAppSessionJwt(p, {
      issuer: "https://shop.test",
      appPublicId: "app_abc",
      adminPublicId: "adm_abc",
      now: NOW,
    })
    const claims = await verifyAppSessionJwt(p, signed.token, {
      audience: "app_abc",
      issuer: "https://shop.test",
      now: NOW + 1_000,
    })

    expect(claims).toMatchObject({
      iss: "https://shop.test",
      aud: "app_abc",
      sub: "adm_abc",
      iat: Math.floor(NOW / 1000),
      exp: Math.floor(NOW / 1000) + 60,
    })
    expect(signed.expiresAt).toBe(claims.exp * 1000)

    const set = await jwks(p, NOW)
    expect(set.keys).toHaveLength(1)
    expect(set.keys[0]).toMatchObject({ kid: signed.kid, alg: "ES256", use: "sig", kty: "EC" })
    expect(set.keys[0]?.d).toBeUndefined()
  })

  it("rejects a tampered payload, the wrong audience and an expired token", async () => {
    const p = platform()
    const signed = await signAppSessionJwt(p, {
      issuer: "https://shop.test",
      appPublicId: "app_abc",
      adminPublicId: "adm_abc",
      now: NOW,
    })

    await expect(
      verifyAppSessionJwt(p, tamperPayload(signed.token, { sub: "adm_evil" }), {
        audience: "app_abc",
        issuer: "https://shop.test",
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "INVALID_APP_SESSION" })
    await expect(
      verifyAppSessionJwt(p, signed.token, {
        audience: "app_other",
        issuer: "https://shop.test",
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "INVALID_APP_SESSION" })
    await expect(
      verifyAppSessionJwt(p, signed.token, {
        audience: "app_abc",
        issuer: "https://evil.test",
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "INVALID_APP_SESSION" })
    await expect(
      verifyAppSessionJwt(p, signed.token, {
        audience: "app_abc",
        issuer: "https://shop.test",
        now: NOW + 66_000,
      }),
    ).rejects.toMatchObject({ code: "INVALID_APP_SESSION" })
    // The 5-second skew still accepts a token just past `exp`.
    await expect(
      verifyAppSessionJwt(p, signed.token, {
        audience: "app_abc",
        issuer: "https://shop.test",
        now: NOW + 64_000,
      }),
    ).resolves.toMatchObject({ aud: "app_abc" })
  })
})

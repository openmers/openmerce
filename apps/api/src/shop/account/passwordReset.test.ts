import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createCustomer, openTestDb } from "@openmers/test-utils"
import { hashPassword, verifyPassword } from "better-auth/crypto"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OLD = "old-password-1"
const NEW = "new-password-1"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness(options: { publicUrl?: string } = {}) {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const [channel] = await loadChannels(platform)
  if (!channel) throw new Error("no channel")

  const email = "ada@example.com"
  const customer = await createCustomer(
    platform,
    { email, channelId: channel.id, firstName: "Ada" },
    NOW,
  )
  const userId = Number(
    sqlite.write
      .prepare(
        "INSERT INTO users (name, email, email_verified, created_at, updated_at) VALUES (?, ?, 1, ?, ?)",
      )
      .run("Ada", email, NOW, NOW).lastInsertRowid,
  )
  sqlite.write
    .prepare("UPDATE customers SET user_id = ?, state = 'active' WHERE id = ?")
    .run(userId, customer.customerId)
  sqlite.write
    .prepare(
      `INSERT INTO accounts (user_id, provider_id, account_id, password, created_at, updated_at)
       VALUES (?, 'credential', ?, ?, ?, ?)`,
    )
    .run(userId, String(userId), await hashPassword(OLD), NOW, NOW)

  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({
    platform,
    channels,
    now: () => NOW,
    authSecret: SECRET,
    ...(options.publicUrl ? { publicUrl: options.publicUrl } : {}),
  })
  const post = (path: string, input: unknown) =>
    app.request(`http://${HOST}/rpc/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    })
  const resetToken = () =>
    (
      JSON.parse(
        sqlite.write
          .prepare(
            "SELECT payload FROM outbox WHERE event = 'customer.password_reset' ORDER BY id DESC",
          )
          .pluck()
          .get() as string,
      ) as { token: string }
    ).token
  return { app, sqlite, post, email, resetToken }
}

describe("shop.account password reset", () => {
  it("answers the same for an existing and an unknown e-mail and writes one outbox row", async () => {
    const h = await harness()
    const known = await h.post("shop/account/auth/requestPasswordReset", { email: h.email })
    const unknown = await h.post("shop/account/auth/requestPasswordReset", {
      email: "yok@example.com",
    })
    expect(known.status).toBe(200)
    expect(unknown.status).toBe(200)
    expect(await known.text()).toBe(await unknown.text())
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM outbox WHERE event = 'customer.password_reset'")
        .pluck()
        .get(),
    ).toBe(1)

    const token = h.resetToken()
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM password_reset_tokens WHERE token_hash = ?")
        .pluck()
        .get(token),
    ).toBe(0)
  })

  it("links the reset mail to the configured publicUrl only", async () => {
    const h = await harness({ publicUrl: "https://shop.example.com/" })
    await h.post("shop/account/auth/requestPasswordReset", { email: h.email })
    const payload = JSON.parse(
      h.sqlite.write
        .prepare(
          "SELECT payload FROM outbox WHERE event = 'customer.password_reset' ORDER BY id DESC",
        )
        .pluck()
        .get() as string,
    ) as { token: string; url?: string }
    expect(payload.url).toBe(`https://shop.example.com/account/reset?token=${payload.token}`)
    expect(payload.url).not.toContain(HOST)
  })

  it("leaves the reset link unset when publicUrl is not configured", async () => {
    const h = await harness()
    await h.post("shop/account/auth/requestPasswordReset", { email: h.email })
    const payload = JSON.parse(
      h.sqlite.write
        .prepare(
          "SELECT payload FROM outbox WHERE event = 'customer.password_reset' ORDER BY id DESC",
        )
        .pluck()
        .get() as string,
    ) as { url?: string }
    expect(payload.url).toBeUndefined()
  })

  it("sets the new password, allows sign-in and rejects a reused token like an unknown one", async () => {
    const h = await harness()
    await h.post("shop/account/auth/requestPasswordReset", { email: h.email })
    const token = h.resetToken()

    const confirmed = await h.post("shop/account/auth/confirmPasswordReset", {
      token,
      password: NEW,
    })
    expect(confirmed.status).toBe(200)
    const hash = h.sqlite.write
      .prepare("SELECT password FROM accounts WHERE provider_id = 'credential'")
      .pluck()
      .get() as string
    expect(await verifyPassword({ hash, password: NEW })).toBe(true)
    expect(await verifyPassword({ hash, password: OLD })).toBe(false)

    const signIn = await h.post("shop/account/auth/signIn", { email: h.email, password: NEW })
    expect(signIn.status).toBe(200)
    expect(signIn.headers.getSetCookie().some((c) => c.startsWith("om_s="))).toBe(true)

    const reused = await h.post("shop/account/auth/confirmPasswordReset", {
      token,
      password: "another-password-1",
    })
    const unknown = await h.post("shop/account/auth/confirmPasswordReset", {
      token: "otk_bilinmeyen",
      password: "another-password-1",
    })
    expect(reused.status).toBe(400)
    expect(unknown.status).toBe(400)
    expect(await reused.text()).toBe(await unknown.text())
  })

  it("keeps the token usable when the password write fails", async () => {
    const h = await harness()
    await h.post("shop/account/auth/requestPasswordReset", { email: h.email })
    const token = h.resetToken()
    h.sqlite.write.exec(
      "CREATE TRIGGER fail_pw BEFORE UPDATE ON accounts BEGIN SELECT RAISE(ABORT, 'boom'); END",
    )

    const failed = await h.post("shop/account/auth/confirmPasswordReset", { token, password: NEW })
    expect(failed.status).toBe(500)
    h.sqlite.write.exec("DROP TRIGGER fail_pw")

    const retried = await h.post("shop/account/auth/confirmPasswordReset", { token, password: NEW })
    expect(retried.status).toBe(200)
    const hash = h.sqlite.write
      .prepare("SELECT password FROM accounts WHERE provider_id = 'credential'")
      .pluck()
      .get() as string
    expect(await verifyPassword({ hash, password: NEW })).toBe(true)
  })
})

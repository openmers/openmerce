import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }
const NEW_PASSWORD = "brand-new-password-1"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({
    platform,
    channels,
    now: () => NOW,
    authSecret: SECRET,
    publicUrl: "https://shop.test",
  })
  const post = (path: string, input: unknown, headers: Record<string, string> = {}) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(input ?? {}),
    })
  const login = async (password = OWNER.password) =>
    cookieOf(await post("auth/login", { email: OWNER.email, password }))
  expect((await post("setup/create", OWNER)).status).toBe(200)
  const one = (query: string) => sqlite.write.prepare(query).pluck().get()
  const resetMails = () =>
    (
      sqlite.write
        .prepare("SELECT payload FROM outbox WHERE event = 'admin.password_reset' ORDER BY id")
        .pluck()
        .all() as string[]
    ).map((payload) => JSON.parse(payload) as { token: string; url?: string })
  return { sqlite, post, login, one, resetMails }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.auth.changePassword", () => {
  it("refuses a wrong current password and changes nothing", async () => {
    const h = await harness()
    const cookie = await h.login()
    const res = await h.post(
      "auth/changePassword",
      { currentPassword: "wrong-password-1", newPassword: NEW_PASSWORD },
      { cookie },
    )
    expect(res.status).toBe(400)
    expect(await h.login()).not.toBe("")
    expect(h.one("SELECT count(*) FROM audit_log WHERE action = 'admins:change_password'")).toBe(0)
  })

  it("changes the password, ends the other sessions and keeps the caller signed in", async () => {
    const h = await harness()
    const caller = await h.login()
    const other = await h.login()
    const res = await h.post(
      "auth/changePassword",
      { currentPassword: OWNER.password, newPassword: NEW_PASSWORD },
      { cookie: caller },
    )
    expect(res.status).toBe(200)
    const fresh = cookieOf(res)
    expect(fresh).not.toBe("")

    expect((await h.post("me", {}, { cookie: other })).status).toBe(401)
    expect((await h.post("me", {}, { cookie: fresh })).status).toBe(200)
    expect(await h.login()).toBe("")
    expect(await h.login(NEW_PASSWORD)).not.toBe("")
    const audit = JSON.stringify(h.sqlite.write.prepare("SELECT * FROM audit_log").all())
    expect(audit).toContain("admins:change_password")
    expect(audit).not.toContain(NEW_PASSWORD)
  })

  it("is refused to a machine key", async () => {
    const h = await harness()
    const cookie = await h.login()
    const issued = await h.post(
      "apiKeys/create",
      { name: "ERP", permissions: ["orders:read"] },
      { cookie },
    )
    const { key } = (await issued.json()) as { key: string }
    const res = await h.post(
      "auth/changePassword",
      { currentPassword: OWNER.password, newPassword: NEW_PASSWORD },
      { authorization: `Bearer ${key}` },
    )
    expect(res.status).toBe(403)
  })
})

describe("admin.auth password reset", () => {
  it("answers the same for unknown, invited and suspended accounts and mails nobody", async () => {
    const h = await harness()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_suspended01",
      name: "S",
      email: "s@example.com",
      password: "suspended-password-1",
      now: NOW,
    })
    h.sqlite.write
      .prepare("UPDATE admin_users SET status = 'suspended' WHERE email = ?")
      .run("s@example.com")
    h.sqlite.write
      .prepare(
        "INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at) VALUES ('adm_invited0001', 'I', 'i@example.com', 'invited', ?, ?)",
      )
      .run(NOW, NOW)

    const bodies: string[] = []
    for (const email of ["nobody@example.com", "i@example.com", "s@example.com"]) {
      const res = await h.post("auth/requestPasswordReset", { email })
      expect(res.status).toBe(200)
      bodies.push(await res.text())
    }
    expect(new Set(bodies).size).toBe(1)
    expect(h.resetMails()).toHaveLength(0)
  })

  it("mails a fragment link, resets once, retires older links and ends every session", async () => {
    const h = await harness()
    const session = await h.login()
    await h.post("auth/requestPasswordReset", { email: OWNER.email })
    await h.post("auth/requestPasswordReset", { email: "OWNER@example.com" })
    const [older, latest] = h.resetMails()
    if (!older || !latest) throw new Error("expected two reset mails")
    expect(latest.url).toBe(`https://shop.test/admin/reset-password#token=${latest.token}`)

    const stale = await h.post("auth/resetPassword", { token: older.token, password: NEW_PASSWORD })
    expect(stale.status).toBe(400)

    const ok = await h.post("auth/resetPassword", { token: latest.token, password: NEW_PASSWORD })
    expect(ok.status).toBe(200)
    expect((await h.post("me", {}, { cookie: session })).status).toBe(401)
    expect(await h.login(NEW_PASSWORD)).not.toBe("")

    const reused = await h.post("auth/resetPassword", {
      token: latest.token,
      password: "x-another-1",
    })
    expect(reused.status).toBe(400)
    expect(await reused.text()).toBe(await stale.text())
    const audit = JSON.stringify(h.sqlite.write.prepare("SELECT * FROM audit_log").all())
    expect(audit).toContain("admins:reset_password")
    expect(audit).not.toContain(latest.token)
  })

  it("limits reset mails to three per email per hour without changing the answer", async () => {
    const h = await harness()
    const bodies: string[] = []
    for (let i = 0; i < 4; i += 1) {
      const res = await h.post("auth/requestPasswordReset", { email: OWNER.email })
      expect(res.status).toBe(200)
      bodies.push(await res.text())
    }
    expect(new Set(bodies).size).toBe(1)
    expect(h.resetMails()).toHaveLength(3)
  })

  it("a reset link dies on suspension and stays dead after reactivation", async () => {
    const h = await harness()
    const cookie = await h.login()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_target0001",
      name: "Target",
      email: "t@example.com",
      password: "target-password-1",
      now: NOW,
    })
    await h.post("auth/requestPasswordReset", { email: "t@example.com" })
    const [mail] = h.resetMails()
    if (!mail) throw new Error("expected a reset mail")

    const suspend = await h.post(
      "admins/setStatus",
      { adminId: "adm_target0001", status: "suspended" },
      { cookie },
    )
    expect(suspend.status).toBe(200)
    const dead = await h.post("auth/resetPassword", { token: mail.token, password: NEW_PASSWORD })
    expect(dead.status).toBe(400)

    const revive = await h.post(
      "admins/setStatus",
      { adminId: "adm_target0001", status: "active" },
      { cookie },
    )
    expect(revive.status).toBe(200)
    const reused = await h.post("auth/resetPassword", { token: mail.token, password: NEW_PASSWORD })
    expect(reused.status).toBe(400)
  })

  it("never redeems a reset token as an invite", async () => {
    const h = await harness()
    await h.post("auth/requestPasswordReset", { email: OWNER.email })
    const [mail] = h.resetMails()
    const res = await h.post("auth/acceptInvite", { token: mail?.token, password: NEW_PASSWORD })
    expect(res.status).toBe(400)
  })
})

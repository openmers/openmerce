import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }
const INVITED = { email: "invited@example.com", password: "invited-password-1" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness(publicUrl?: string) {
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
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET, publicUrl })
  const post = (path: string, input: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input ?? {}),
    })
  const loginOwner = async () => {
    expect((await post("setup/create", OWNER)).status).toBe(200)
    return cookieOf(await post("auth/login", { email: OWNER.email, password: OWNER.password }))
  }
  const inviteMail = () =>
    JSON.parse(
      sqlite.write
        .prepare("SELECT payload FROM outbox WHERE event = 'admin.invite' ORDER BY id DESC")
        .pluck()
        .get() as string,
    ) as { token: string; url?: string }
  const inviteToken = () => inviteMail().token
  const client = (cookie?: string) => rpcTestClient(app, HOST, cookie).admin.invites
  return { app, sqlite, post, client, loginOwner, inviteMail, inviteToken }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.invites", () => {
  it("creates an invite, writes the outbox mail and audits the write", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()

    const res = await h.client(cookie).create.$post({
      json: { email: INVITED.email, name: "New" },
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: boolean; adminId: string }
    expect(body).toMatchObject({ ok: true })
    expect(body.adminId).toMatch(/^adm_/)

    const row = h.sqlite.write
      .prepare("SELECT status, name FROM admin_users WHERE email = ?")
      .get(INVITED.email) as { status: string; name: string }
    expect(row).toEqual({ status: "invited", name: "New" })
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM outbox WHERE event = 'admin.invite'")
        .pluck()
        .get(),
    ).toBe(1)
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM audit_log WHERE action = 'admins:invite'")
        .pluck()
        .get(),
    ).toBe(1)
  })

  it("links the admin accept page with the token in the fragment, never in audit data", async () => {
    const h = await harness("https://shop.test/")
    const owner = await h.loginOwner()
    await h.client(owner).create.$post({ json: { email: INVITED.email } })

    const mail = h.inviteMail()
    expect(mail.url).toBe(`https://shop.test/admin/invite#token=${mail.token}`)
    const audit = h.sqlite.write.prepare("SELECT * FROM audit_log").all()
    expect(JSON.stringify(audit)).not.toContain(mail.token)
  })

  it("accepts the invite, sets the password and makes the admin active", async () => {
    const h = await harness()
    const owner = await h.loginOwner()
    await h.client(owner).create.$post({ json: { email: INVITED.email } })

    const accepted = await h.post("auth/acceptInvite", {
      token: h.inviteToken(),
      password: INVITED.password,
    })
    expect(accepted.status).toBe(200)
    expect(await accepted.json()).toEqual({ ok: true })
    expect(
      h.sqlite.write
        .prepare("SELECT status FROM admin_users WHERE email = ?")
        .pluck()
        .get(INVITED.email),
    ).toBe("active")

    const login = await h.post("auth/login", {
      email: INVITED.email,
      password: INVITED.password,
    })
    expect(login.status).toBe(200)
    expect(cookieOf(login)).not.toBe("")
  })

  it("returns the same response for an unknown token and a reused token", async () => {
    const h = await harness()
    const owner = await h.loginOwner()
    await h.client(owner).create.$post({ json: { email: INVITED.email } })
    const token = h.inviteToken()
    expect((await h.post("auth/acceptInvite", { token, password: INVITED.password })).status).toBe(
      200,
    )

    const reused = await h.post("auth/acceptInvite", { token, password: "another-password-1" })
    const unknown = await h.post("auth/acceptInvite", {
      token: "otk_bilinmeyen",
      password: "another-password-1",
    })
    expect(reused.status).toBe(400)
    expect(unknown.status).toBe(400)
    expect(await reused.text()).toBe(await unknown.text())
  })

  it("answers 403 without admins:write", async () => {
    const h = await harness()
    await h.loginOwner()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00002",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
      now: NOW,
    })
    const login = await h.post("auth/login", {
      email: "n@example.com",
      password: "norole-password-1",
    })
    const res = await h.client(cookieOf(login)).create.$post({ json: { email: "x@example.com" } })
    expect(res.status).toBe(403)
  })
})

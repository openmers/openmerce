import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, createChannel, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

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
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const post = (path: string, input: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ json: input }),
    })
  const login = async (email = OWNER.email, password = OWNER.password) => {
    const res = await post("auth/login", { email, password })
    return res.headers
      .getSetCookie()
      .find((c) => c.startsWith("om_a="))
      ?.split(";")[0]
  }
  const mainId = () =>
    (sqlite.read.prepare(`SELECT id FROM channels WHERE code = 'main'`).get() as { id: number }).id
  const insertAudit = (row: {
    publicId: string
    action: string
    entityType?: string
    channelId?: number | null
    createdAt: number
    actorId?: number | null
    before?: string
  }) =>
    sqlite.write
      .prepare(
        `INSERT INTO audit_log (public_id, actor_type, actor_id, action, entity_type,
           entity_public_id, channel_id, before, after, request_id, created_at)
         VALUES (?, 'admin', ?, ?, ?, NULL, ?, ?, NULL, NULL, ?)`,
      )
      .run(
        row.publicId,
        row.actorId ?? null,
        row.action,
        row.entityType ?? null,
        row.channelId ?? null,
        row.before ?? null,
        row.createdAt,
      )
  const client = (cookie?: string) => rpcTestClient(app, HOST, cookie).admin.audit
  return { platform, sqlite, post, login, client, mainId, insertAudit }
}

type Body = {
  items: {
    id: string
    actor: { type: string; id: number | null; name: string | null }
    action: string
    entityType: string | null
    channelId: number | null
  }[]
  nextCursor: string | null
}
const json = async (res: Response) => (await res.json()) as Body

describe("admin.audit.list", () => {
  it("pages newest first, applies action/entity filters, resolves the actor and hides bodies", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()
    const ch = h.mainId()
    h.insertAudit({
      publicId: "aud_a",
      action: "settings:write",
      entityType: "settings",
      channelId: ch,
      createdAt: NOW,
      actorId: 1,
      before: '{"email":"secret@example.com"}',
    })
    h.insertAudit({
      publicId: "aud_b",
      action: "orders:write",
      entityType: "order",
      channelId: ch,
      createdAt: NOW + 1,
    })
    h.insertAudit({
      publicId: "aud_c",
      action: "settings:write",
      entityType: "settings",
      channelId: ch,
      createdAt: NOW + 2,
    })

    const first = await json(await h.client(cookie).list.$post({ json: { limit: 2 } }))
    expect(first.items.map((r) => r.id)).toEqual(["aud_c", "aud_b"])
    expect(first.items[0]?.actor).toEqual({ type: "admin", id: null, name: null })
    expect(first.nextCursor).not.toBeNull()
    expect(JSON.stringify(first)).not.toContain("secret@example.com")

    const second = await json(
      await h.client(cookie).list.$post({ json: { limit: 2, cursor: first.nextCursor as string } }),
    )
    expect(second.items.map((r) => r.id)[0]).toBe("aud_a")
    expect(second.nextCursor).toBeNull()
    expect(second.items[0]?.actor.name).toBe("Owner")

    const byAction = await json(
      await h.client(cookie).list.$post({ json: { action: "settings:write" } }),
    )
    expect(byAction.items.map((r) => r.id)).toEqual(["aud_c", "aud_a"])
    const byEntity = await json(
      await h.client(cookie).list.$post({ json: { entityType: "order" } }),
    )
    expect(byEntity.items.map((r) => r.id)).toEqual(["aud_b"])
  })

  it("scopes to the active channel; channel-less rows need global audit:read", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const ownerCookie = await h.login()
    const ch = h.mainId()
    const other = await createChannel(
      h.platform,
      { publicId: "chn_side", code: "side", isDefault: false },
      NOW,
    )
    const otherId = (
      h.sqlite.read.prepare(`SELECT id FROM channels WHERE public_id = ?`).get(other) as {
        id: number
      }
    ).id
    h.insertAudit({
      publicId: "aud_ch1",
      action: "settings:write",
      channelId: ch,
      createdAt: NOW + 1,
    })
    h.insertAudit({
      publicId: "aud_null",
      action: "admins:setup",
      channelId: null,
      createdAt: NOW + 2,
    })
    h.insertAudit({
      publicId: "aud_ch2",
      action: "settings:write",
      channelId: otherId,
      createdAt: NOW + 3,
    })

    const ownerView = await json(await h.client(ownerCookie).list.$post({ json: {} }))
    const ownerIds = ownerView.items.map((r) => r.id)
    expect(ownerIds).toContain("aud_null")
    expect(ownerIds).toContain("aud_ch1")
    expect(ownerIds).not.toContain("aud_ch2")

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_scoped001",
      name: "Scoped",
      email: "scoped@example.com",
      password: "scoped-password-1",
      role: { code: "auditor", permissions: ["audit:read"], channelId: ch },
    })
    const scoped = await h.login("scoped@example.com", "scoped-password-1")
    const scopedView = await json(await h.client(scoped).list.$post({ json: {} }))
    const scopedIds = scopedView.items.map((r) => r.id)
    expect(scopedIds).toContain("aud_ch1")
    expect(scopedIds).not.toContain("aud_null")
    expect(scopedIds).not.toContain("aud_ch2")
  })

  it("answers 403 without audit:read", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    await h.login()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00003",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
    })
    const cookie = await h.login("n@example.com", "norole-password-1")
    expect((await h.client(cookie).list.$post({ json: {} })).status).toBe(403)
  })
})

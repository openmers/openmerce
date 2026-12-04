import { admin } from "@openmers/contract"
import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { hashPassword } from "better-auth/crypto"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { agentTools } from "../../features/agent/tools/registry"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }
const STORE = { currency: "TRY", lang: "tr", timezone: "Europe/Istanbul", country: "TR" }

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
  const call = (path: string, input?: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  return { sqlite, call }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

async function setupAndLogin(h: Awaited<ReturnType<typeof harness>>): Promise<string> {
  expect((await h.call("setup/create", { ...OWNER, store: STORE })).status).toBe(200)
  const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
  expect(login.status).toBe(200)
  return cookieOf(login)
}

describe("admin.tax.categories.list", () => {
  it("returns the preset categories with their zone rates", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const res = await h.call("tax/categories/list", {}, cookie)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      json: { items: { code: string; name: string; rates: unknown[] }[] }
    }
    expect(body.json.items).toMatchObject([
      { code: "standard", name: "Standard", rates: [{ zone: "TR", rateBp: 2000 }] },
      { code: "reduced", name: "Reduced", rates: [{ zone: "TR", rateBp: 1000 }] },
      { code: "super_reduced", name: "Super reduced", rates: [{ zone: "TR", rateBp: 100 }] },
    ])
  })

  it("requires products:read", async () => {
    const h = await harness()
    await setupAndLogin(h)
    const w = h.sqlite.write
    const id = w
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_noread00001', 'N', 'n@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid
    w.prepare(
      `INSERT INTO admin_accounts (admin_user_id, provider_id, account_id, password, created_at, updated_at)
       VALUES (?, 'credential', ?, ?, ?, ?)`,
    ).run(id, String(id), await hashPassword("no-read-password-1"), NOW, NOW)
    const login = await h.call("auth/login", {
      email: "n@example.com",
      password: "no-read-password-1",
    })
    expect((await h.call("tax/categories/list", {}, cookieOf(login))).status).toBe(403)
  })

  it("is exposed to the agent as a read tool", () => {
    const tool = agentTools(admin).find((entry) => entry.name === "tax_categories_list")
    expect(tool).toMatchObject({ risk: "read", path: ["admin", "tax", "categories", "list"] })
  })
})

describe("admin.tax.presets.list", () => {
  it("returns at least 40 countries with the reviewed rates", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const res = await h.call("tax/presets/list", {}, cookie)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      json: {
        reviewed: string
        items: {
          country: string
          pricesIncludeTax: boolean
          rates: { code: string; rateBp: number }[]
        }[]
      }
    }
    expect(body.json.reviewed).toBe("2026-12")
    expect(body.json.items.length).toBeGreaterThanOrEqual(40)
    expect(body.json.items.find((item) => item.country === "FR")).toMatchObject({
      pricesIncludeTax: true,
      rates: [
        { code: "standard", rateBp: 2000 },
        { code: "reduced", rateBp: 1000 },
        { code: "reduced_low", rateBp: 550 },
        { code: "super_reduced", rateBp: 210 },
      ],
    })
  })

  it("is exposed to the agent as a read tool", () => {
    const tool = agentTools(admin).find((entry) => entry.name === "tax_presets_list")
    expect(tool).toMatchObject({ risk: "read", path: ["admin", "tax", "presets", "list"] })
  })
})

describe("admin.tax.presets.use", () => {
  it("applies TR on a fresh store and returns the zone rates", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const res = await h.call("tax/presets/use", { country: "TR" }, cookie)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { json: unknown }).json).toEqual({
      zone: "TR",
      created: 0,
      updated: 0,
      unchanged: 3,
    })

    const list = await h.call("tax/categories/list", {}, cookie)
    const body = (await list.json()) as {
      json: { items: { code: string; rates: { zone: string; rateBp: number }[] }[] }
    }
    expect(body.json.items).toMatchObject([
      { code: "standard", rates: [{ zone: "TR", rateBp: 2000 }] },
      { code: "reduced", rates: [{ zone: "TR", rateBp: 1000 }] },
      { code: "super_reduced", rates: [{ zone: "TR", rateBp: 100 }] },
    ])
  })

  it("lists categories in preset rate order after adding a country", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    expect((await h.call("tax/presets/use", { country: "FR" }, cookie)).status).toBe(200)
    const list = await h.call("tax/categories/list", {}, cookie)
    const body = (await list.json()) as { json: { items: { code: string }[] } }
    expect(body.json.items.map((item) => item.code)).toEqual([
      "standard",
      "reduced",
      "reduced_low",
      "super_reduced",
    ])
  })

  it("requires settings:write", async () => {
    const h = await harness()
    await setupAndLogin(h)
    const w = h.sqlite.write
    const id = w
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_nowrite0001', 'N', 'nw@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid
    w.prepare(
      `INSERT INTO admin_accounts (admin_user_id, provider_id, account_id, password, created_at, updated_at)
       VALUES (?, 'credential', ?, ?, ?, ?)`,
    ).run(id, String(id), await hashPassword("no-write-password-1"), NOW, NOW)
    const login = await h.call("auth/login", {
      email: "nw@example.com",
      password: "no-write-password-1",
    })
    expect((await h.call("tax/presets/use", { country: "TR" }, cookieOf(login))).status).toBe(403)
  })

  it("rejects an unknown country with 400", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    expect((await h.call("tax/presets/use", { country: "US" }, cookie)).status).toBe(400)
  })

  it("is exposed to the agent as a money tool", () => {
    const tool = agentTools(admin).find((entry) => entry.name === "tax_presets_use")
    expect(tool).toMatchObject({ risk: "money", path: ["admin", "tax", "presets", "use"] })
  })
})

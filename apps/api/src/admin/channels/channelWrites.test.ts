import {
  createChannelRegistry,
  createDefaultChannel,
  insertChannel,
  loadChannels,
} from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { hc } from "hono/client"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import type { RpcApp } from "../../rpc"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** Real SQLite + migrations, set up owner session; the `hc` client can target another Host. */
async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  await insertChannel(
    platform,
    {
      publicId: "chn_b2b",
      code: "b2b",
      defaultCurrency: "EUR",
      currencies: ["EUR"],
      langs: ["en"],
    },
    NOW,
  )
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const raw = (path: string, input: unknown, cookie = "", host = HOST) =>
    app.request(`http://${host}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", host, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ json: input }),
    })
  expect((await raw("setup/create", OWNER)).status).toBe(200)
  const cookie = cookieOf(await raw("auth/login", { email: OWNER.email, password: OWNER.password }))
  const client = (host = HOST, session = cookie) =>
    hc<RpcApp>(`http://${host}/rpc`, {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => app.request(input, init),
      headers: session ? { cookie: session } : {},
    }).admin.channels
  return { sqlite, raw, cookie, client }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

const settings = {
  id: "chn_main",
  defaultCurrency: "EUR",
  currencies: ["EUR", "USD"],
  defaultLang: "de",
  langs: ["de", "en"],
  timezone: "Europe/Berlin",
}

describe("admin.channels writes", () => {
  it("update round-trips through get; a stale version is CONFLICT", async () => {
    const h = await harness()
    const channels = h.client()
    const before = await channels.get.$post({ json: { id: "chn_main" } })
    const beforeBody = await before.json()
    if (!("version" in beforeBody)) throw new Error("unexpected get response")
    expect(beforeBody).toMatchObject({ id: "chn_main", isDefault: true })
    const version = beforeBody.version

    const saved = await channels.update.$post({ json: { ...settings, version } })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toMatchObject({ version: version + 1 })
    const after = await channels.get.$post({ json: { id: "chn_main" } })
    expect(await after.json()).toMatchObject({ ...settings, version: version + 1 })

    const stale = await channels.update.$post({ json: { ...settings, version } })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ code: "CONFLICT" })

    const invalid = await channels.update.$post({
      json: { ...settings, currencies: ["USD"], version },
    })
    expect(invalid.status).toBe(400)
    expect((await channels.get.$post({ json: { id: "chn_none" } })).status).toBe(404)
  })

  it("added domain is served on the next request; duplicates are CONFLICT", async () => {
    const h = await harness()
    expect((await h.client("new.test").list.$post({ json: {} })).status).toBe(404)
    expect(
      (await h.client().domains.add.$post({ json: { id: "chn_main", domain: "NEW.test" } })).status,
    ).toBe(200)
    expect((await h.client("new.test").list.$post({ json: {} })).status).toBe(200)

    const dup = await h.client().domains.add.$post({ json: { id: "chn_b2b", domain: "new.test" } })
    expect(dup.status).toBe(409)
    expect(await dup.json()).toMatchObject({ code: "CONFLICT" })

    // First domain of a channel becomes its primary.
    await h.client().domains.add.$post({ json: { id: "chn_b2b", domain: "b2b.test" } })
    const b2b = await h.client().get.$post({ json: { id: "chn_b2b" } })
    const b2bBody = await b2b.json()
    if (!("domains" in b2bBody)) throw new Error("unexpected get response")
    expect(b2bBody.domains).toEqual([
      { domain: "b2b.test", isPrimary: true, secondaryMode: null, defaultLang: null },
    ])
  })

  it("never removes the request's host or a primary still needed; setPrimary swaps", async () => {
    const h = await harness()
    const lockedCode = async (domain: string, host = HOST) => {
      const res = await h.client(host).domains.remove.$post({ json: { id: "chn_main", domain } })
      return [res.status, ((await res.json()) as { code?: string }).code]
    }
    // Last domain of the default channel, and the host of this request.
    expect(await lockedCode(HOST)).toEqual([409, "DOMAIN_LOCKED"])

    await h.client().domains.add.$post({ json: { id: "chn_main", domain: "other.test" } })
    expect(await lockedCode("other.test", "other.test")).toEqual([409, "DOMAIN_LOCKED"])
    expect(await lockedCode(HOST, "other.test")).toEqual([409, "DOMAIN_LOCKED"])

    const swap = await h
      .client()
      .domains.setPrimary.$post({ json: { id: "chn_main", domain: "other.test" } })
    expect(swap.status).toBe(200)
    expect(
      (
        await h
          .client("other.test")
          .domains.remove.$post({ json: { id: "chn_main", domain: HOST } })
      ).status,
    ).toBe(200)
    expect((await h.client().list.$post({ json: {} })).status).toBe(404)
    expect(
      (
        await h
          .client("other.test")
          .domains.remove.$post({ json: { id: "chn_main", domain: "gone.test" } })
      ).status,
    ).toBe(404)
  })

  it("writes answer 403 without channels:write", async () => {
    const h = await harness()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00001",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
      now: NOW,
    })
    const cookie = cookieOf(
      await h.raw("auth/login", { email: "n@example.com", password: "norole-password-1" }),
    )
    const channels = h.client(HOST, cookie)
    expect(
      (await channels.domains.add.$post({ json: { id: "chn_main", domain: "x.test" } })).status,
    ).toBe(403)
    expect((await channels.update.$post({ json: { ...settings, version: 0 } })).status).toBe(403)
  })
})

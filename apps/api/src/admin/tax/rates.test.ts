import { admin } from "@openmers/contract"
import { hashPassword } from "better-auth/crypto"
import { afterEach, describe, expect, it } from "vitest"
import { agentTools } from "../../features/agent/tools/registry"
import { closeHarnesses, cookieOf, harness, NOW, setupAndLogin } from "./__testing__/harness"

afterEach(closeHarnesses)

describe("admin.tax.rates.set", () => {
  async function noWriteCookie(h: Awaited<ReturnType<typeof harness>>): Promise<string> {
    const w = h.sqlite.write
    const id = w
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_ratenowrite', 'N', 'rn@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid
    w.prepare(
      `INSERT INTO admin_accounts (admin_user_id, provider_id, account_id, password, created_at, updated_at)
       VALUES (?, 'credential', ?, ?, ?, ?)`,
    ).run(id, String(id), await hashPassword("no-rate-write-1"), NOW, NOW)
    const login = await h.call("auth/login", {
      email: "rn@example.com",
      password: "no-rate-write-1",
    })
    return cookieOf(login)
  }

  it("requires settings:write", async () => {
    const h = await harness()
    await setupAndLogin(h)
    const cookie = await noWriteCookie(h)
    const res = await h.call(
      "tax/rates/set",
      { zoneId: "zon_any", categoryCode: "standard", rateBp: 2000 },
      cookie,
    )
    expect(res.status).toBe(403)
  })

  it("rejects an unknown zone with 404", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const res = await h.call(
      "tax/rates/set",
      { zoneId: "zon_missing", categoryCode: "standard", rateBp: 2000 },
      cookie,
    )
    expect(res.status).toBe(404)
  })

  it("sets a rate and lists it back", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const before = (await (await h.call("tax/categories/list", {}, cookie)).json()) as {
      json: { zones: { id: string; name: string }[] }
    }
    const zone = before.json.zones.find((item) => item.name === "TR")
    expect(zone).toBeDefined()

    const res = await h.call(
      "tax/rates/set",
      { zoneId: zone?.id, categoryCode: "standard", rateBp: 1800 },
      cookie,
    )
    expect(res.status).toBe(200)
    expect(((await res.json()) as { json: unknown }).json).toEqual({ change: "updated" })

    const list = (await (await h.call("tax/categories/list", {}, cookie)).json()) as {
      json: {
        items: { code: string; rates: { zoneId: string; rateBp: number }[] }[]
      }
    }
    expect(
      list.json.items
        .find((item) => item.code === "standard")
        ?.rates.find((rate) => rate.zoneId === zone?.id)?.rateBp,
    ).toBe(1800)
  })

  it("is exposed to the agent as a money tool", () => {
    const tool = agentTools(admin).find((entry) => entry.name === "tax_rates_set")
    expect(tool).toMatchObject({ risk: "money", path: ["admin", "tax", "rates", "set"] })
  })
})

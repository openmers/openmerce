import { admin } from "@openmers/contract"
import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { agentTools } from "../../features/agent/tools/registry"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { closeHarnesses, cookieOf, HOST, harness, NOW, setupAndLogin } from "./__testing__/harness"

afterEach(closeHarnesses)

describe("admin.tax.rates.set", () => {
  async function noWriteCookie(h: Awaited<ReturnType<typeof harness>>): Promise<string> {
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_ratenowrite",
      name: "N",
      email: "rn@example.com",
      password: "no-rate-write-1",
      now: NOW,
    })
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
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const res = await tax.rates.set.$post({
      json: { zoneId: "zon_any", categoryCode: "standard", rateBp: 2000 },
    })
    expect(res.status).toBe(403)
  })

  it("rejects an unknown zone with 404", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const res = await tax.rates.set.$post({
      json: { zoneId: "zon_missing", categoryCode: "standard", rateBp: 2000 },
    })
    expect(res.status).toBe(404)
  })

  it("rejects empty or oversized zone and category ids with 400", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    for (const json of [
      { zoneId: "", categoryCode: "standard", rateBp: 2000 },
      { zoneId: "z".repeat(65), categoryCode: "standard", rateBp: 2000 },
      { zoneId: "zon_any", categoryCode: "c".repeat(65), rateBp: 2000 },
    ]) {
      expect((await tax.rates.set.$post({ json })).status).toBe(400)
    }
  })

  it("sets a rate and lists it back", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const before = (await (await tax.categories.list.$post({ json: {} })).json()) as {
      zones: { id: string; name: string }[]
    }
    const zone = before.zones.find((item) => item.name === "TR")
    expect(zone).toBeDefined()

    const res = await tax.rates.set.$post({
      json: { zoneId: zone?.id ?? "", categoryCode: "standard", rateBp: 1800 },
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ change: "updated" })

    const list = (await (await tax.categories.list.$post({ json: {} })).json()) as {
      items: { code: string; rates: { zoneId: string; rateBp: number }[] }[]
    }
    expect(
      list.items
        .find((item) => item.code === "standard")
        ?.rates.find((rate) => rate.zoneId === zone?.id)?.rateBp,
    ).toBe(1800)
  })

  it("is exposed to the agent as a money tool", () => {
    const tool = agentTools(admin).find((entry) => entry.name === "tax_rates_set")
    expect(tool).toMatchObject({ risk: "money", path: ["admin", "tax", "rates", "set"] })
  })
})

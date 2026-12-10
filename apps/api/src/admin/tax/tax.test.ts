import { admin } from "@openmers/contract"
import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { agentTools } from "../../features/agent/tools/registry"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { closeHarnesses, cookieOf, HOST, harness, NOW, setupAndLogin } from "./__testing__/harness"

afterEach(closeHarnesses)

describe("admin.tax.categories.list", () => {
  it("returns the preset categories with their zone rates", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const res = await tax.categories.list.$post({ json: {} })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      items: { code: string; name: string; rates: unknown[] }[]
    }
    expect(body.items).toMatchObject([
      { code: "standard", name: "Standard", rates: [{ zone: "TR", rateBp: 2000 }] },
      { code: "reduced", name: "Reduced", rates: [{ zone: "TR", rateBp: 1000 }] },
      { code: "super_reduced", name: "Super reduced", rates: [{ zone: "TR", rateBp: 100 }] },
    ])
  })

  it("requires products:read", async () => {
    const h = await harness()
    await setupAndLogin(h)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_noread00001",
      name: "N",
      email: "n@example.com",
      password: "no-read-password-1",
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "n@example.com",
      password: "no-read-password-1",
    })
    const tax = rpcTestClient(h.app, HOST, cookieOf(login)).admin.tax
    expect((await tax.categories.list.$post({ json: {} })).status).toBe(403)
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
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const res = await tax.presets.list.$post({ json: {} })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      reviewed: string
      items: {
        country: string
        pricesIncludeTax: boolean
        rates: { code: string; rateBp: number }[]
      }[]
    }
    expect(body.reviewed).toBe("2026-12")
    expect(body.items.length).toBeGreaterThanOrEqual(40)
    expect(body.items.find((item) => item.country === "FR")).toMatchObject({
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
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const res = await tax.presets.use.$post({ json: { country: "TR" } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ zone: "TR", created: 0, updated: 0, unchanged: 3 })

    const list = await tax.categories.list.$post({ json: {} })
    const body = (await list.json()) as {
      items: { code: string; rates: { zone: string; rateBp: number }[] }[]
    }
    expect(body.items).toMatchObject([
      { code: "standard", rates: [{ zone: "TR", rateBp: 2000 }] },
      { code: "reduced", rates: [{ zone: "TR", rateBp: 1000 }] },
      { code: "super_reduced", rates: [{ zone: "TR", rateBp: 100 }] },
    ])
  })

  it("lists categories in preset rate order after adding a country", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    expect((await tax.presets.use.$post({ json: { country: "FR" } })).status).toBe(200)
    const list = await tax.categories.list.$post({ json: {} })
    const body = (await list.json()) as { items: { code: string }[] }
    expect(body.items.map((item) => item.code)).toEqual([
      "standard",
      "reduced",
      "reduced_low",
      "super_reduced",
    ])
  })

  it("requires settings:write", async () => {
    const h = await harness()
    await setupAndLogin(h)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_nowrite0001",
      name: "N",
      email: "nw@example.com",
      password: "no-write-password-1",
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "nw@example.com",
      password: "no-write-password-1",
    })
    const tax = rpcTestClient(h.app, HOST, cookieOf(login)).admin.tax
    expect((await tax.presets.use.$post({ json: { country: "TR" } })).status).toBe(403)
  })

  it("rejects an unknown country with 400", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    expect((await tax.presets.use.$post({ json: { country: "US" } })).status).toBe(400)
  })

  it("is exposed to the agent as a money tool", () => {
    const tool = agentTools(admin).find((entry) => entry.name === "tax_presets_use")
    expect(tool).toMatchObject({ risk: "money", path: ["admin", "tax", "presets", "use"] })
  })
})

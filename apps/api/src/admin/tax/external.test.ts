import { admin } from "@openmers/contract"
import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { agentTools } from "../../features/agent/tools/registry"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { closeHarnesses, cookieOf, HOST, harness, NOW, setupAndLogin } from "./__testing__/harness"

afterEach(closeHarnesses)

describe("admin.tax.external", () => {
  it("reads the off default and reports no provider in the test server", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const res = await tax.external.get.$post({ json: {} })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ enabled: false, configured: false })
  })

  it("requires settings:read to read and settings:write to update", async () => {
    const h = await harness()
    expect((await h.call("setup/create", { ...OWNER_FALLBACK })).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.tax
    expect((await anonymous.external.get.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_tax_reader01",
      name: "Reader",
      email: "tax-reader@example.com",
      password: "tax-reader-password-1",
      role: { code: "tax_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "tax-reader@example.com",
      password: "tax-reader-password-1",
    })
    const tax = rpcTestClient(h.app, HOST, cookieOf(login)).admin.tax
    expect((await tax.external.get.$post({ json: {} })).status).toBe(200)
    expect((await tax.external.update.$post({ json: { enabled: true } })).status).toBe(403)
  })

  it("stores the channel opt-in and reads it back", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const tax = rpcTestClient(h.app, HOST, cookie).admin.tax
    const updated = await tax.external.update.$post({ json: { enabled: true } })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toEqual({ enabled: true, configured: false })
    expect(await (await tax.external.get.$post({ json: {} })).json()).toEqual({
      enabled: true,
      configured: false,
    })
  })

  it("exposes read and write tools to the agent", () => {
    const tools = agentTools(admin)
    expect(tools.find((entry) => entry.name === "tax_external_get")).toMatchObject({
      risk: "read",
      path: ["admin", "tax", "external", "get"],
    })
    expect(tools.find((entry) => entry.name === "tax_external_update")).toMatchObject({
      risk: "write",
      path: ["admin", "tax", "external", "update"],
    })
  })
})

// The harness's setup owner; kept local so this file does not depend on another feature's constants.
const OWNER_FALLBACK = {
  name: "Owner",
  email: "owner@example.com",
  password: "correct-password-123",
  store: { currency: "TRY", lang: "tr", timezone: "Europe/Istanbul", country: "TR" },
}

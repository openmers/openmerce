import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import {
  cookieOf,
  HOST,
  harness,
  NOW,
  OWNER,
  pair,
  setupAndLogin,
} from "../products/__testing__/harness"

const DEFAULTS = { maxDays: 14, description: "", customerCanRequest: true, autoApprove: false }

describe("admin return settings", () => {
  it("returns the defaults when unset", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const returns = rpcTestClient(h.app, HOST, cookie).admin.returns
    const res = await returns.settings.get.$post({ json: {} })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(DEFAULTS)
  })

  it("requires settings:read to read and settings:write to update", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.returns
    expect((await anonymous.settings.get.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_returns_reader",
      name: "Reader",
      email: "returns-reader@example.com",
      password: "returns-reader-123",
      role: { code: "returns_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "returns-reader@example.com",
      password: "returns-reader-123",
    })
    const returns = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.returns
    expect((await returns.settings.get.$post({ json: {} })).status).toBe(200)
    expect((await returns.settings.update.$post({ json: { maxDays: 7 } })).status).toBe(403)
  })

  it("updates only the provided keys", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const returns = rpcTestClient(h.app, HOST, cookie).admin.returns
    const updated = await returns.settings.update.$post({
      json: { maxDays: 21, description: "21 days", customerCanRequest: false, autoApprove: true },
    })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({
      maxDays: 21,
      description: "21 days",
      customerCanRequest: false,
      autoApprove: true,
    })

    await returns.settings.update.$post({ json: { maxDays: 30 } })
    const got = await returns.settings.get.$post({ json: {} })
    expect(await got.json()).toMatchObject({
      maxDays: 30,
      description: "21 days",
      customerCanRequest: false,
      autoApprove: true,
    })
  })
})

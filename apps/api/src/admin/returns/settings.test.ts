import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const DEFAULTS = { maxDays: 14, description: "", customerCanRequest: true, autoApprove: false }

describe("admin return settings", () => {
  it("returns the defaults when unset", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const res = await h.call("returns/settings/get", {}, cookie)
    expect(res.status).toBe(200)
    expect((await res.json()).json).toEqual(DEFAULTS)
  })

  it("requires settings:read to read and settings:write to update", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("returns/settings/get", {})).status).toBe(401)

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
    const cookie = pair(cookieOf(login))
    expect((await h.call("returns/settings/get", {}, cookie)).status).toBe(200)
    expect((await h.call("returns/settings/update", { maxDays: 7 }, cookie)).status).toBe(403)
  })

  it("updates only the provided keys", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const updated = await h.call(
      "returns/settings/update",
      { maxDays: 21, description: "21 days", customerCanRequest: false, autoApprove: true },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).json).toMatchObject({
      maxDays: 21,
      description: "21 days",
      customerCanRequest: false,
      autoApprove: true,
    })

    await h.call("returns/settings/update", { maxDays: 30 }, cookie)
    expect((await (await h.call("returns/settings/get", {}, cookie)).json()).json).toMatchObject({
      maxDays: 30,
      description: "21 days",
      customerCanRequest: false,
      autoApprove: true,
    })
  })
})

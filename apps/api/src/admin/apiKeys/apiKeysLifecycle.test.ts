import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { bearer, closeHarnesses, harness, NOW } from "./apiKeys.testUtils"

afterEach(closeHarnesses)

describe("machine key lifecycle", () => {
  it("records last use (throttled) and refuses the key once it expires", async () => {
    let now = NOW
    const h = await harness(() => now)
    const cookie = await h.loginOwner()
    const res = await h.client(cookie).create.$post({
      json: { name: "Temp", permissions: ["settings:read"], expiresAt: NOW + 60 * 60_000 },
    })
    expect(res.status).toBe(200)
    const { key } = (await res.json()) as { key: string }
    const lastUsed = () => h.sqlite.write.prepare("SELECT last_used_at FROM api_keys").pluck().get()

    expect((await h.post("redirects/list", {}, bearer(key))).status).toBe(200)
    expect(lastUsed()).toBe(NOW)
    now = NOW + 60_000
    expect((await h.post("redirects/list", {}, bearer(key))).status).toBe(200)
    expect(lastUsed()).toBe(NOW)

    now = NOW + 60 * 60_000
    expect((await h.post("redirects/list", {}, bearer(key))).status).toBe(401)
    const [item] = (await (await h.client(cookie).list.$post()).json()) as { expiresAt: number }[]
    expect(item?.expiresAt).toBe(NOW + 60 * 60_000)
  })

  it("refuses an expiry in the past on create", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const res = await h.client(cookie).create.$post({
      json: { name: "Old", permissions: ["settings:read"], expiresAt: NOW - 1 },
    })
    expect(res.status).toBe(400)
  })

  it("shrinks to the issuer's current grants when the issuer is demoted", async () => {
    const h = await harness()
    await h.loginOwner()
    await createAdminUser(h.sqlite.write, {
      email: "k@example.com",
      password: "keys-password-123",
      role: { code: "keys", permissions: ["apiKeys:write", "settings:read", "settings:write"] },
      now: NOW,
    })
    const { key } = await h.issue(await h.login("k@example.com", "keys-password-123"), [
      "settings:read",
      "settings:write",
    ])
    const create = () => h.post("redirects/create", { fromPath: "/a", toPath: "/b" }, bearer(key))
    expect((await create()).status).toBe(200)

    h.sqlite.write.prepare("DELETE FROM role_permissions WHERE permission = 'settings:write'").run()
    expect((await create()).status).toBe(403)
    expect((await h.post("redirects/list", {}, bearer(key))).status).toBe(200)
  })
})

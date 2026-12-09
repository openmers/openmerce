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

const items = [{ label: "Home", targetType: "url" as const, target: "/" }]

describe("admin menu endpoints", () => {
  it("no session 401, and pages:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.menus
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_menu_reader",
      name: "Reader",
      email: "menu-reader@example.com",
      password: "menu-reader-123",
      role: { code: "menu_reader", permissions: ["pages:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "menu-reader@example.com",
      password: "menu-reader-123",
    })
    const menus = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.menus
    expect((await menus.list.$post({ json: {} })).status).toBe(200)
    const denied = await menus.set.$post({ json: { handle: "header", title: "Header", items } })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ code: "FORBIDDEN" })
  })

  it("set → get → list → version conflict → delete", async () => {
    const h = await harness()
    const menus = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.menus

    const created = await menus.set.$post({ json: { handle: "header", title: "Header", items } })
    expect(created.status).toBe(200)
    const body = await created.json()
    expect(body).toMatchObject({ ok: true, handle: "header", version: 0 })
    const publicId = "publicId" in body ? body.publicId : ""
    expect(publicId).toMatch(/^mnu_/)

    const got = await menus.get.$post({ json: { handle: "header" } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      publicId,
      handle: "header",
      title: "Header",
      items: [{ label: "Home", targetType: "url", target: "/", broken: false }],
    })

    const listed = await menus.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    const page = (await listed.json()) as { items: { handle: string }[] }
    expect(page.items.map((item) => item.handle)).toEqual(["header"])

    const updated = await menus.set.$post({
      json: {
        handle: "header",
        version: 0,
        title: "Header 2",
        items: [...items, { label: "Shop", targetType: "url", target: "/shop" }],
      },
    })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ ok: true, version: 1 })
    const stale = await menus.set.$post({
      json: { handle: "header", version: 0, title: "Stale", items },
    })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ code: "CONFLICT" })

    const removed = await menus.delete.$post({ json: { handle: "header" } })
    expect(removed.status).toBe(200)
    expect(await removed.json()).toMatchObject({ ok: true, publicId })
    const missing = await menus.get.$post({ json: { handle: "header" } })
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ code: "NOT_FOUND", message: "menu not found" })
  })

  it("rejects invalid input with the failing fields", async () => {
    const h = await harness()
    const menus = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.menus

    const res = await menus.get.$post({ json: { handle: "" } })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { code: string; data: { issues: { path: string[] }[] } }
    expect(body.code).toBe("BAD_REQUEST")
    expect(body.data.issues[0]?.path).toEqual(["handle"])
  })
})

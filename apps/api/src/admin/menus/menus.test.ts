import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const items = [{ label: "Home", targetType: "url", target: "/" }]

describe("admin menu endpoints", () => {
  it("no session 401, and pages:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("menus/list", {})).status).toBe(401)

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
    const cookie = pair(cookieOf(login))
    expect((await h.call("menus/list", {}, cookie)).status).toBe(200)
    expect(
      (await h.call("menus/set", { handle: "header", title: "Header", items }, cookie)).status,
    ).toBe(403)
  })

  it("set → get → list → version conflict → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const created = await h.call("menus/set", { handle: "header", title: "Header", items }, cookie)
    expect(created.status).toBe(200)
    const body = (await created.json()) as {
      json: { ok: boolean; publicId: string; handle: string; version: number }
    }
    expect(body.json).toMatchObject({ ok: true, handle: "header", version: 0 })
    const publicId = body.json.publicId
    expect(publicId).toMatch(/^mnu_/)

    const got = await h.call("menus/get", { handle: "header" }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      publicId,
      handle: "header",
      title: "Header",
      items: [{ label: "Home", targetType: "url", target: "/", broken: false }],
    })

    const listed = await h.call("menus/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect((await listed.json()).json.items.map((item: { handle: string }) => item.handle)).toEqual(
      ["header"],
    )

    const updated = await h.call(
      "menus/set",
      {
        handle: "header",
        version: 0,
        title: "Header 2",
        items: [items[0], { label: "Shop", targetType: "url", target: "/shop" }],
      },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).json).toMatchObject({ ok: true, version: 1 })
    expect(
      (await h.call("menus/set", { handle: "header", version: 0, title: "Stale", items }, cookie))
        .status,
    ).toBe(409)

    const removed = await h.call("menus/delete", { handle: "header" }, cookie)
    expect(removed.status).toBe(200)
    expect((await removed.json()).json).toMatchObject({ ok: true, publicId })
    expect((await h.call("menus/get", { handle: "header" }, cookie)).status).toBe(404)
  })
})

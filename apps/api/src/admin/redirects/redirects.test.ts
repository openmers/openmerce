import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { twoChannels } from "../__testing__/twoChannels"
import {
  cookieOf,
  HOST,
  harness,
  NOW,
  OWNER,
  pair,
  setupAndLogin,
} from "../products/__testing__/harness"

describe("admin redirect endpoints", () => {
  it("requires a session and settings:write for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("redirects/list", {})).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_redirect_reader",
      name: "Reader",
      email: "redirect-reader@example.com",
      password: "redirect-reader-123",
      role: { code: "redirect_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "redirect-reader@example.com",
      password: "redirect-reader-123",
    })
    const cookie = pair(cookieOf(login))
    expect((await h.call("redirects/list", {}, cookie)).status).toBe(200)
    expect(
      (await h.call("redirects/create", { fromPath: "/a", toPath: "/b" }, cookie)).status,
    ).toBe(403)
    expect((await h.call("redirects/import", { items: [] }, cookie)).status).toBe(403)
  })

  it("creates, lists, imports and deletes redirects", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const created = await h.call(
      "redirects/create",
      { fromPath: "/old", toPath: "/new", status: 302 },
      cookie,
    )
    expect(created.status).toBe(200)
    expect((await created.json()).json).toMatchObject({
      ok: true,
      fromPath: "/old",
      toPath: "/new",
      status: 302,
    })
    expect(
      (await h.call("redirects/create", { fromPath: "/old", toPath: "/x" }, cookie)).status,
    ).toBe(409)

    const listed = await h.call("redirects/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect((await listed.json()).json.items).toMatchObject([
      { fromPath: "/old", toPath: "/new", status: 302, source: "manual" },
    ])

    const imported = await h.call(
      "redirects/import",
      {
        items: [
          { fromPath: "/a", toPath: "/b" },
          { fromPath: "/old", toPath: "/c" },
        ],
      },
      cookie,
    )
    expect(imported.status).toBe(200)
    expect((await imported.json()).json).toMatchObject({ created: 1, skipped: 1 })

    const removed = await h.call("redirects/delete", { fromPath: "/old" }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("redirects/delete", { fromPath: "/old" }, cookie)).status).toBe(404)
  })

  it("serves the storefront lookup and purges the redirect tag on writes", async () => {
    const h = await harness()
    const purged: string[][] = []
    h.platform.purge = async (tags: readonly string[]) => {
      purged.push([...tags])
    }
    const cookie = await setupAndLogin(h)
    expect(
      (await h.call("redirects/create", { fromPath: "/old", toPath: "/new", status: 302 }, cookie))
        .status,
    ).toBe(200)
    expect(purged).toContainEqual(["redirects"])

    const res = await h.app.request(
      `http://${HOST}/api/catalog/redirect?path=${encodeURIComponent("/old/")}`,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ to: "/new", status: 302 })
    expect(res.headers.get("cache-tag")).toContain("redirects")
    expect(res.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=300")

    const missing = await h.app.request(
      `http://${HOST}/api/catalog/redirect?path=${encodeURIComponent("/missing")}`,
    )
    expect(missing.status).toBe(404)

    await h.call("redirects/delete", { fromPath: "/old" }, cookie)
    expect(purged.length).toBeGreaterThanOrEqual(2)
  })

  it("scopes redirects to the caller's channel", async () => {
    const { asB, asOwner } = await twoChannels()
    expect(
      (await asOwner("redirects/create", { fromPath: "/shared", toPath: "/main" })).status,
    ).toBe(200)
    const listed = await asB("redirects/list", { limit: 10 })
    expect(listed.status).toBe(200)
    expect(listed.body.items).toEqual([])
    expect((await asB("redirects/delete", { fromPath: "/shared" })).status).toBe(404)
  })
})

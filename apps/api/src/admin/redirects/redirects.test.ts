import { createAdminUser } from "@openmers/test-utils"
import { hc } from "hono/client"
import { describe, expect, it } from "vitest"
import type { RpcApp } from "../../rpc"
import { rpcTestClient } from "../../rpc/__testing__/hc"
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
    const anonymous = rpcTestClient(h.app, HOST).admin.redirects
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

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
    const redirects = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.redirects
    expect((await redirects.list.$post({ json: {} })).status).toBe(200)
    const created = await redirects.create.$post({ json: { fromPath: "/a", toPath: "/b" } })
    expect(created.status).toBe(403)
    expect((await redirects.import.$post({ json: { items: [] } })).status).toBe(403)
  })

  it("creates, lists, imports and deletes redirects", async () => {
    const h = await harness()
    const redirects = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.redirects

    const created = await redirects.create.$post({
      json: { fromPath: "/old", toPath: "/new", status: 302 },
    })
    expect(created.status).toBe(200)
    expect(await created.json()).toMatchObject({
      ok: true,
      fromPath: "/old",
      toPath: "/new",
      status: 302,
    })
    expect(
      (await redirects.create.$post({ json: { fromPath: "/old", toPath: "/x" } })).status,
    ).toBe(409)

    const listed = await redirects.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(((await listed.json()) as { items: unknown }).items).toMatchObject([
      { fromPath: "/old", toPath: "/new", status: 302, source: "manual" },
    ])

    const imported = await redirects.import.$post({
      json: {
        items: [
          { fromPath: "/a", toPath: "/b" },
          { fromPath: "/old", toPath: "/c" },
        ],
      },
    })
    expect(imported.status).toBe(200)
    expect(await imported.json()).toMatchObject({ created: 1, skipped: 1 })

    const removed = await redirects.delete.$post({ json: { fromPath: "/old" } })
    expect(removed.status).toBe(200)
    expect((await redirects.delete.$post({ json: { fromPath: "/old" } })).status).toBe(404)
  })

  it("purges the redirect tag on writes and serves the storefront lookup", async () => {
    const h = await harness()
    const purged: string[][] = []
    h.platform.purge = async (tags: readonly string[]) => {
      purged.push([...tags])
    }
    const redirects = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.redirects
    expect(
      (await redirects.create.$post({ json: { fromPath: "/old", toPath: "/new", status: 302 } }))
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

    await redirects.delete.$post({ json: { fromPath: "/old" } })
    expect(purged.length).toBeGreaterThanOrEqual(2)
  })

  it("scopes redirects to the caller's channel", async () => {
    const { h, b } = await twoChannels()
    const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
    const owner = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.redirects
    const wholesale = hc<RpcApp>(`http://${HOST}/rpc`, {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
      headers: { cookie: b, "x-openmers-channel": "wholesale" },
    }).admin.redirects

    const created = await owner.create.$post({ json: { fromPath: "/shared", toPath: "/main" } })
    expect(created.status).toBe(200)
    const listed = await wholesale.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(((await listed.json()) as { items: unknown }).items).toEqual([])
    expect((await wholesale.delete.$post({ json: { fromPath: "/shared" } })).status).toBe(404)
  })
})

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

const EN = [{ lang: "en", title: "About" }]

describe("admin page endpoints", () => {
  it("no session 401, and pages:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.pages
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_page_reader",
      name: "Reader",
      email: "page-reader@example.com",
      password: "page-reader-123",
      role: { code: "page_reader", permissions: ["pages:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "page-reader@example.com",
      password: "page-reader-123",
    })
    const pages = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.pages
    expect((await pages.list.$post({ json: {} })).status).toBe(200)
    const denied = await pages.create.$post({ json: { translations: EN } })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ code: "FORBIDDEN" })
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const pages = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.pages
    h.setup()

    const created = await pages.create.$post({
      json: { translations: [{ lang: "en", title: "About Us", bodyMd: "# Hi" }] },
    })
    expect(created.status).toBe(200)
    const body = (await created.json()) as { ok: boolean; publicId: string; version: number }
    expect(body).toMatchObject({ ok: true, version: 0 })
    const publicId = body.publicId
    expect(publicId).toMatch(/^pg_/)

    const got = await pages.get.$post({ json: { publicId } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      publicId,
      status: "draft",
      translations: [{ lang: "en", title: "About Us", slug: "about-us", bodyMd: "# Hi" }],
      channelIds: ["chn_main"],
    })

    const listed = await pages.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    const page = (await listed.json()) as { items: { publicId: string }[] }
    expect(page.items.map((item) => item.publicId)).toEqual([publicId])

    const updated = await pages.update.$post({
      json: { publicId, version: 0, patch: { status: "published", robots: "noindex" } },
    })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ ok: true, version: 1 })
    const stale = await pages.update.$post({ json: { publicId, version: 0, patch: {} } })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ code: "CONFLICT" })

    const channels = await pages.setChannels.$post({ json: { publicId, channelIds: [] } })
    expect(channels.status).toBe(200)
    const afterChannels = await pages.get.$post({ json: { publicId } })
    expect(((await afterChannels.json()) as { channelIds: string[] }).channelIds).toEqual([])

    const removed = await pages.delete.$post({ json: { publicId, version: 1 } })
    expect(removed.status).toBe(200)
    const missing = await pages.get.$post({ json: { publicId } })
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ code: "NOT_FOUND", message: "page not found" })
  })

  it("assigns published channel pages to legal roles and rejects drafts or unknown ids", async () => {
    const h = await harness()
    const pages = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.pages
    h.setup()

    const created = await pages.create.$post({ json: { translations: EN } })
    const { publicId } = (await created.json()) as { publicId: string }

    const draft = await pages.legalRoles.set.$post({
      json: {
        terms: publicId,
        privacy: null,
        returns: null,
        shipping: null,
        "distance-sales": null,
      },
    })
    expect(draft.status).toBe(400)
    expect(await draft.json()).toMatchObject({ code: "INVALID_INPUT" })

    const updated = await pages.update.$post({
      json: { publicId, version: 0, patch: { status: "published" } },
    })
    expect(updated.status).toBe(200)

    const saved = await pages.legalRoles.set.$post({
      json: {
        terms: publicId,
        privacy: null,
        returns: null,
        shipping: null,
        "distance-sales": null,
      },
    })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({
      terms: publicId,
      privacy: null,
      returns: null,
      shipping: null,
      "distance-sales": null,
    })

    expect(await (await pages.legalRoles.get.$post({})).json()).toEqual({
      terms: publicId,
      privacy: null,
      returns: null,
      shipping: null,
      "distance-sales": null,
    })

    const unknown = await pages.legalRoles.set.$post({
      json: {
        terms: "pg_0000000000",
        privacy: null,
        returns: null,
        shipping: null,
        "distance-sales": null,
      },
    })
    expect(unknown.status).toBe(400)
  })

  it("rejects invalid input with the failing fields", async () => {
    const h = await harness()
    const pages = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.pages

    const res = await pages.get.$post({ json: { publicId: "" } })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { code: string; data: { issues: { path: string[] }[] } }
    expect(body.code).toBe("BAD_REQUEST")
    expect(body.data.issues[0]?.path).toEqual(["publicId"])
  })
})

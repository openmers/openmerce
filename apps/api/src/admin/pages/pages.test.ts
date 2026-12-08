import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const EN = [{ lang: "en", title: "About" }]

describe("admin page endpoints", () => {
  it("no session 401, and pages:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("pages/list", {})).status).toBe(401)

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
    const cookie = pair(cookieOf(login))
    expect((await h.call("pages/list", {}, cookie)).status).toBe(200)
    expect((await h.call("pages/create", { translations: EN }, cookie)).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()

    const created = await h.call(
      "pages/create",
      { translations: [{ lang: "en", title: "About Us", bodyMd: "# Hi" }] },
      cookie,
    )
    expect(created.status).toBe(200)
    const body = (await created.json()) as {
      json: { ok: boolean; publicId: string; version: number }
    }
    expect(body.json).toMatchObject({ ok: true, version: 0 })
    const publicId = body.json.publicId
    expect(publicId).toMatch(/^pg_/)

    const got = await h.call("pages/get", { publicId }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      publicId,
      status: "draft",
      translations: [{ lang: "en", title: "About Us", slug: "about-us", bodyMd: "# Hi" }],
      channelIds: ["chn_main"],
    })

    const listed = await h.call("pages/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect(
      (await listed.json()).json.items.map((item: { publicId: string }) => item.publicId),
    ).toEqual([publicId])

    const updated = await h.call(
      "pages/update",
      { publicId, version: 0, patch: { status: "published", robots: "noindex" } },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).json).toMatchObject({ ok: true, version: 1 })
    expect((await h.call("pages/update", { publicId, version: 0, patch: {} }, cookie)).status).toBe(
      409,
    )

    const channels = await h.call("pages/setChannels", { publicId, channelIds: [] }, cookie)
    expect(channels.status).toBe(200)
    expect(
      (await (await h.call("pages/get", { publicId }, cookie)).json()).json.channelIds,
    ).toEqual([])

    const removed = await h.call("pages/delete", { publicId, version: 1 }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("pages/get", { publicId }, cookie)).status).toBe(404)
  })
})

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

const EN = [{ lang: "en", title: "Hello" }]

describe("admin blog endpoints", () => {
  it("no session 401, and pages:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("posts/list", {})).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_post_reader",
      name: "Reader",
      email: "post-reader@example.com",
      password: "post-reader-123",
      role: { code: "post_reader", permissions: ["pages:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "post-reader@example.com",
      password: "post-reader-123",
    })
    const cookie = pair(cookieOf(login))
    expect((await h.call("posts/list", {}, cookie)).status).toBe(200)
    expect((await h.call("posts/create", { translations: EN }, cookie)).status).toBe(403)
  })

  it("create → get → update → setTags → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()

    const created = await h.call(
      "posts/create",
      { translations: [{ lang: "en", title: "Hello World", bodyMd: "# Hi" }] },
      cookie,
    )
    const body = (await created.json()) as {
      json: { ok: boolean; publicId: string; version: number }
    }
    expect(body.json).toMatchObject({ ok: true, version: 0 })
    const publicId = body.json.publicId
    expect(publicId).toMatch(/^post_/)

    const got = await h.call("posts/get", { publicId }, cookie)
    expect((await got.json()).json).toMatchObject({
      publicId,
      status: "draft",
      translations: [{ lang: "en", title: "Hello World", slug: "hello-world", bodyMd: "# Hi" }],
      channelIds: ["chn_main"],
    })

    const updated = await h.call(
      "posts/update",
      { publicId, version: 0, patch: { status: "published", authorName: "Ada" } },
      cookie,
    )
    expect((await updated.json()).json).toMatchObject({ ok: true, version: 1 })

    const tag = await rpcTestClient(h.app, HOST, cookie).admin["post-tags"].create.$post({
      json: { translations: [{ lang: "en", name: "News" }] },
    })
    const tagId = ((await tag.json()) as { publicId: string }).publicId
    expect(tagId).toMatch(/^ptag_/)
    const tagged = await h.call("posts/setTags", { publicId, tagIds: [tagId] }, cookie)
    expect(tagged.status).toBe(200)
    expect((await (await h.call("posts/get", { publicId }, cookie)).json()).json.tagIds).toEqual([
      tagId,
    ])

    const removed = await h.call("posts/delete", { publicId, version: 1 }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("posts/get", { publicId }, cookie)).status).toBe(404)
  })
})

import { memoryStorage } from "@openmers/core"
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
    const anonymous = rpcTestClient(h.app, HOST).admin.posts
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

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
    const posts = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.posts
    expect((await posts.list.$post({ json: {} })).status).toBe(200)
    const denied = await posts.create.$post({ json: { translations: EN } })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ code: "FORBIDDEN" })
  })

  it("create → get → update → setTags → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const posts = rpcTestClient(h.app, HOST, cookie).admin.posts
    h.setup()

    const created = await posts.create.$post({
      json: { translations: [{ lang: "en", title: "Hello World", bodyMd: "# Hi" }] },
    })
    expect(created.status).toBe(200)
    const body = (await created.json()) as { ok: boolean; publicId: string; version: number }
    expect(body).toMatchObject({ ok: true, version: 0 })
    const publicId = body.publicId
    expect(publicId).toMatch(/^post_/)

    const got = await posts.get.$post({ json: { publicId } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      publicId,
      status: "draft",
      translations: [{ lang: "en", title: "Hello World", slug: "hello-world", bodyMd: "# Hi" }],
      channelIds: ["chn_main"],
    })

    const updated = await posts.update.$post({
      json: { publicId, version: 0, patch: { status: "published", authorName: "Ada" } },
    })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ ok: true, version: 1 })
    const stale = await posts.update.$post({ json: { publicId, version: 0, patch: {} } })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ code: "CONFLICT" })

    const tag = await rpcTestClient(h.app, HOST, cookie).admin.postTags.create.$post({
      json: { translations: [{ lang: "en", name: "News" }] },
    })
    const tagId = ((await tag.json()) as { publicId: string }).publicId
    expect(tagId).toMatch(/^ptag_/)
    const tagged = await posts.setTags.$post({ json: { publicId, tagIds: [tagId] } })
    expect(tagged.status).toBe(200)
    const afterTags = await posts.get.$post({ json: { publicId } })
    expect(((await afterTags.json()) as { tagIds: string[] }).tagIds).toEqual([tagId])

    const removed = await posts.delete.$post({ json: { publicId, version: 1 } })
    expect(removed.status).toBe(200)
    const missing = await posts.get.$post({ json: { publicId } })
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ code: "NOT_FOUND", message: "post not found" })
  })

  it("rejects invalid input with the failing fields", async () => {
    const h = await harness()
    const posts = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.posts

    const res = await posts.get.$post({ json: { publicId: "" } })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { code: string; data: { issues: { path: string[] }[] } }
    expect(body.code).toBe("BAD_REQUEST")
    expect(body.data.issues[0]?.path).toEqual(["publicId"])
  })

  it("stores a channel cover and rejects media outside the channel", async () => {
    const h = await harness({ storage: memoryStorage() })
    const posts = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.posts
    h.setup()

    const seedMedia = (publicId: string, mime: string, channelId?: number) => {
      h.sqlite.write
        .prepare(
          `INSERT INTO media
             (public_id, status, bucket, key, mime, width, height, sizes, created_at, updated_at)
           VALUES (?, 'ready', 'public', ?, ?, 800, 600, '[320]', ?, ?)`,
        )
        .run(publicId, `public/media/${publicId}.png`, mime, NOW, NOW)
      if (channelId === undefined) return
      const id = h.sqlite.write
        .prepare("SELECT id FROM media WHERE public_id = ?")
        .pluck()
        .get(publicId)
      h.sqlite.write
        .prepare("INSERT INTO media_channels (media_id, channel_id, created_at) VALUES (?, ?, ?)")
        .run(Number(id), channelId, NOW)
    }
    seedMedia("med_cover", "image/png", 1)
    seedMedia("med_other", "image/png")
    seedMedia("med_doc", "application/pdf", 1)

    const created = await posts.create.$post({
      json: { coverMediaId: "med_cover", translations: [{ lang: "en", title: "Covered" }] },
    })
    expect(created.status).toBe(200)
    const { publicId } = (await created.json()) as { publicId: string }
    const got = (await (await posts.get.$post({ json: { publicId } })).json()) as {
      coverMediaId: string | null
      cover: { url: string } | null
    }
    expect(got.coverMediaId).toBe("med_cover")
    expect(got.cover?.url).toBe("https://media.test/public/media/med_cover.png")

    const foreign = await posts.create.$post({
      json: { coverMediaId: "med_other", translations: [{ lang: "en", title: "Foreign" }] },
    })
    expect(foreign.status).toBe(404)
    expect(await foreign.json()).toMatchObject({ code: "NOT_FOUND" })

    const nonImage = await posts.create.$post({
      json: { coverMediaId: "med_doc", translations: [{ lang: "en", title: "Doc" }] },
    })
    expect(nonImage.status).toBe(400)
    expect(await nonImage.json()).toMatchObject({ code: "INVALID_INPUT" })
  })
})

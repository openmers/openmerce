import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { twoChannels } from "../__testing__/twoChannels"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const EN = [{ lang: "en", name: "Summer" }]

describe("admin collection endpoints", () => {
  it("no session 401, and products:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("collections/list", {})).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_collection_reader",
      name: "Reader",
      email: "collection-reader@example.com",
      password: "collection-reader-123",
      role: { code: "collection_reader", permissions: ["products:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "collection-reader@example.com",
      password: "collection-reader-123",
    })
    const cookie = pair(cookieOf(login))
    expect((await h.call("collections/list", {}, cookie)).status).toBe(200)
    expect((await h.call("collections/create", { translations: EN }, cookie)).status).toBe(403)
    expect(
      (
        await h.call(
          "collections/setProducts",
          { publicId: "col_missing", productPublicIds: [] },
          cookie,
        )
      ).status,
    ).toBe(403)
  })

  it("create → get → list → update → move → membership → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()

    const created = await h.call(
      "collections/create",
      { translations: [{ lang: "en", name: "Summer Sale" }] },
      cookie,
    )
    expect(created.status).toBe(200)
    const body = (await created.json()) as {
      json: { ok: boolean; publicId: string; version: number }
    }
    expect(body.json).toMatchObject({ ok: true, version: 0 })
    const publicId = body.json.publicId
    expect(publicId).toMatch(/^col_/)

    const got = await h.call("collections/get", { publicId }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      publicId,
      parentId: null,
      translations: [{ lang: "en", name: "Summer Sale", slug: "summer-sale" }],
      channelIds: ["chn_main"],
      productPublicIds: [],
    })

    const listed = await h.call("collections/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect(
      (await listed.json()).json.items.map((item: { publicId: string }) => item.publicId),
    ).toEqual([publicId])

    const updated = await h.call(
      "collections/update",
      {
        publicId,
        version: 0,
        translations: [{ lang: "en", name: "Summer Sale", slug: "summer-deals" }],
        patch: {},
      },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).json).toMatchObject({ ok: true, version: 1 })
    expect(
      (await h.call("collections/update", { publicId, version: 0, patch: {} }, cookie)).status,
    ).toBe(409)

    const moved = await h.call(
      "collections/move",
      { publicId, parentId: null, position: 2 },
      cookie,
    )
    expect(moved.status).toBe(200)
    expect(
      (await (await h.call("collections/get", { publicId }, cookie)).json()).json,
    ).toMatchObject({ position: 2 })

    const product = await h.call(
      "products/create",
      {
        translations: [{ lang: "en", name: "T-shirt", slug: "tshirt" }],
        variants: [{ sku: "TS-1", taxCategoryCode: "standard" }],
      },
      cookie,
    )
    expect(product.status).toBe(200)
    const productPublicId = ((await product.json()) as { json: { publicId: string } }).json.publicId

    const members = await h.call(
      "collections/setProducts",
      { publicId, productPublicIds: [productPublicId] },
      cookie,
    )
    expect(members.status).toBe(200)
    expect(
      (await (await h.call("collections/get", { publicId }, cookie)).json()).json.productPublicIds,
    ).toEqual([productPublicId])

    const channels = await h.call("collections/setChannels", { publicId, channelIds: [] }, cookie)
    expect(channels.status).toBe(200)
    expect(
      (await (await h.call("collections/get", { publicId }, cookie)).json()).json.channelIds,
    ).toEqual([])

    const removed = await h.call("collections/delete", { publicId, version: 1 }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("collections/get", { publicId }, cookie)).status).toBe(404)
  })

  it("refuses deleting a collection with children and a non-empty filters list", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const root = await h.call("collections/create", { translations: EN }, cookie)
    const rootId = ((await root.json()) as { json: { publicId: string } }).json.publicId
    const child = await h.call(
      "collections/create",
      { parentId: rootId, translations: [{ lang: "en", name: "Child" }] },
      cookie,
    )
    expect(child.status).toBe(200)
    expect(
      (await h.call("collections/delete", { publicId: rootId, version: 0 }, cookie)).status,
    ).toBe(409)
    expect(
      (
        await h.call(
          "collections/create",
          { translations: EN, filters: [{ code: "manual" }] },
          cookie,
        )
      ).status,
    ).toBe(400)
  })

  it("hides other channels' collections from a sub-channel admin", async () => {
    const { asB, asOwner } = await twoChannels()
    const owner = await asOwner("collections/create", {
      translations: [{ lang: "en", name: "Main only" }],
    })
    const mainId = (owner.body as { publicId: string }).publicId
    expect((await asB("collections/get", { publicId: mainId })).status).toBe(404)

    const created = await asB("collections/create", {
      translations: [{ lang: "en", name: "Wholesale" }],
    })
    expect(created.status).toBe(200)
    const wholesaleId = (created.body as { publicId: string }).publicId
    expect((await asB("collections/get", { publicId: wholesaleId })).status).toBe(200)
    const listed = await asB("collections/list", { limit: 10 })
    expect(
      (listed.body as { items: { publicId: string }[] }).items.map((item) => item.publicId),
    ).toEqual([wholesaleId])
  })
})

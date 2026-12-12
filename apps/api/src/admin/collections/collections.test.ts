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

const EN = [{ lang: "en", name: "Summer" }]

describe("admin collection endpoints", () => {
  it("no session 401, and products:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.collections
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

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
    const collections = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.collections
    expect((await collections.list.$post({ json: {} })).status).toBe(200)
    expect((await collections.create.$post({ json: { translations: EN } })).status).toBe(403)
    expect(
      (
        await collections.setProducts.$post({
          json: { publicId: "col_missing", productPublicIds: [] },
        })
      ).status,
    ).toBe(403)
  })

  it("duplicate creates a hidden copy with a free slug; unknown is 404", async () => {
    const h = await harness()
    const collections = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.collections
    const created = await collections.create.$post({ json: { translations: EN } })
    const { publicId } = (await created.json()) as { publicId: string }

    const copied = await collections.duplicate.$post({ json: { publicId } })
    expect(copied.status).toBe(200)
    const copy = (await copied.json()) as { publicId: string }
    expect(copy.publicId).not.toBe(publicId)
    expect(
      await (await collections.get.$post({ json: { publicId: copy.publicId } })).json(),
    ).toMatchObject({
      channelIds: [],
      translations: [{ lang: "en", name: "Summer (copy)", slug: "summer-copy" }],
    })
    expect((await collections.duplicate.$post({ json: { publicId: "col_missing" } })).status).toBe(
      404,
    )
  })

  it("create → get → list → update → move → membership → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const collections = rpcTestClient(h.app, HOST, cookie).admin.collections
    h.setup()

    const created = await collections.create.$post({
      json: { translations: [{ lang: "en", name: "Summer Sale" }] },
    })
    expect(created.status).toBe(200)
    const body = (await created.json()) as { ok: boolean; publicId: string; version: number }
    expect(body).toMatchObject({ ok: true, version: 0 })
    const publicId = body.publicId
    expect(publicId).toMatch(/^col_/)

    const got = await collections.get.$post({ json: { publicId } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      publicId,
      parentId: null,
      translations: [{ lang: "en", name: "Summer Sale", slug: "summer-sale" }],
      channelIds: ["chn_main"],
      productPublicIds: [],
    })

    const listed = await collections.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(
      ((await listed.json()) as { items: { publicId: string }[] }).items.map(
        (item) => item.publicId,
      ),
    ).toEqual([publicId])

    const updated = await collections.update.$post({
      json: {
        publicId,
        version: 0,
        translations: [{ lang: "en", name: "Summer Sale", slug: "summer-deals" }],
        patch: {},
      },
    })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ ok: true, version: 1 })
    expect(
      (await collections.update.$post({ json: { publicId, version: 0, patch: {} } })).status,
    ).toBe(409)

    const moved = await collections.move.$post({ json: { publicId, parentId: null, position: 2 } })
    expect(moved.status).toBe(200)
    expect(await (await collections.get.$post({ json: { publicId } })).json()).toMatchObject({
      position: 2,
    })

    const products = rpcTestClient(h.app, HOST, cookie).admin.products
    const product = await products.create.$post({
      json: {
        translations: [{ lang: "en", name: "T-shirt", slug: "tshirt" }],
        variants: [{ sku: "TS-1", taxCategoryCode: "standard" }],
      },
    })
    expect(product.status).toBe(200)
    const productPublicId = ((await product.json()) as { publicId: string }).publicId

    const members = await collections.setProducts.$post({
      json: { publicId, productPublicIds: [productPublicId] },
    })
    expect(members.status).toBe(200)
    expect(await (await collections.get.$post({ json: { publicId } })).json()).toMatchObject({
      productPublicIds: [productPublicId],
    })

    const channels = await collections.setChannels.$post({ json: { publicId, channelIds: [] } })
    expect(channels.status).toBe(200)
    expect(await (await collections.get.$post({ json: { publicId } })).json()).toMatchObject({
      channelIds: [],
    })

    const removed = await collections.delete.$post({ json: { publicId, version: 1 } })
    expect(removed.status).toBe(200)
    expect((await collections.get.$post({ json: { publicId } })).status).toBe(404)
  })

  it("refuses deleting a collection with children and a non-empty filters list", async () => {
    const h = await harness()
    const collections = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.collections
    const root = await collections.create.$post({ json: { translations: EN } })
    const rootId = ((await root.json()) as { publicId: string }).publicId
    const child = await collections.create.$post({
      json: { parentId: rootId, translations: [{ lang: "en", name: "Child" }] },
    })
    expect(child.status).toBe(200)
    expect(
      (await collections.delete.$post({ json: { publicId: rootId, version: 0 } })).status,
    ).toBe(409)
    expect(
      (
        await collections.create.$post({
          json: { translations: EN, filters: [{ code: "manual" }] },
        })
      ).status,
    ).toBe(400)
  })

  it("hides other channels' collections from a sub-channel admin", async () => {
    const { h, b } = await twoChannels()
    const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
    const owner = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.collections
    const wholesale = hc<RpcApp>(`http://${HOST}/rpc`, {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
      headers: { cookie: b, "x-openmers-channel": "wholesale" },
    }).admin.collections

    const created = await owner.create.$post({
      json: { translations: [{ lang: "en", name: "Main only" }] },
    })
    const mainId = ((await created.json()) as { publicId: string }).publicId
    expect((await wholesale.get.$post({ json: { publicId: mainId } })).status).toBe(404)

    const own = await wholesale.create.$post({
      json: { translations: [{ lang: "en", name: "Wholesale" }] },
    })
    expect(own.status).toBe(200)
    const wholesaleId = ((await own.json()) as { publicId: string }).publicId
    expect((await wholesale.get.$post({ json: { publicId: wholesaleId } })).status).toBe(200)
    const listed = await wholesale.list.$post({ json: { limit: 10 } })
    expect(
      ((await listed.json()) as { items: { publicId: string }[] }).items.map(
        (item) => item.publicId,
      ),
    ).toEqual([wholesaleId])
  })
})

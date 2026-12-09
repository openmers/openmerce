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

const EN = [{ lang: "en", name: "Color" }]

async function twoChannelClients() {
  const { h, b } = await twoChannels()
  const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
  const owner = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.facets
  const wholesale = hc<RpcApp>(`http://${HOST}/rpc`, {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
    headers: { cookie: b, "x-openmers-channel": "wholesale" },
  }).admin.facets
  return { owner, wholesale }
}

describe("admin facet endpoints", () => {
  it("no session 401, and products:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.facets
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_facet_reader",
      name: "Reader",
      email: "facet-reader@example.com",
      password: "facet-reader-123",
      role: { code: "facet_reader", permissions: ["products:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "facet-reader@example.com",
      password: "facet-reader-123",
    })
    const facets = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.facets
    expect((await facets.list.$post({ json: {} })).status).toBe(200)
    expect((await facets.create.$post({ json: { code: "color", translations: EN } })).status).toBe(
      403,
    )
    expect(
      (await facets.setChannels.$post({ json: { code: "color", channelIds: [] } })).status,
    ).toBe(403)
    expect((await facets.delete.$post({ json: { code: "color" } })).status).toBe(403)
    expect(
      (
        await facets.values.create.$post({
          json: { facetCode: "color", code: "red", translations: EN },
        })
      ).status,
    ).toBe(403)
  })

  it("create → get → list → update → values → setChannels → delete", async () => {
    const h = await harness()
    const facets = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.facets

    const created = await facets.create.$post({ json: { code: "color", translations: EN } })
    expect(created.status).toBe(200)
    expect(await created.json()).toMatchObject({ ok: true, code: "color" })

    const got = await facets.get.$post({ json: { code: "color" } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      code: "color",
      private: false,
      translations: EN,
      channelIds: ["chn_main"],
      values: [],
    })

    const listed = await facets.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(
      ((await listed.json()) as { items: { code: string }[] }).items.map((i) => i.code),
    ).toEqual(["color"])

    const updated = await facets.update.$post({
      json: {
        code: "color",
        patch: { private: true, translations: [{ lang: "en", name: "Colour" }] },
      },
    })
    expect(updated.status).toBe(200)
    expect(await (await facets.get.$post({ json: { code: "color" } })).json()).toMatchObject({
      private: true,
      translations: [{ lang: "en", name: "Colour" }],
    })

    const value = await facets.values.create.$post({
      json: { facetCode: "color", code: "red", translations: [{ lang: "en", name: "Red" }] },
    })
    expect(value.status).toBe(200)
    expect(await value.json()).toMatchObject({ ok: true, facetCode: "color", code: "red" })

    const valueUpdated = await facets.values.update.$post({
      json: {
        facetCode: "color",
        code: "red",
        patch: { code: "crimson", translations: [{ lang: "en", name: "Crimson" }] },
      },
    })
    expect(valueUpdated.status).toBe(200)
    expect(
      (
        (await (await facets.get.$post({ json: { code: "color" } })).json()) as {
          values: unknown
        }
      ).values,
    ).toMatchObject([{ code: "crimson", channelIds: ["chn_main"] }])

    const moved = await facets.values.setChannels.$post({
      json: { facetCode: "color", code: "crimson", channelIds: [] },
    })
    expect(moved.status).toBe(200)
    expect(
      (
        (await (await facets.get.$post({ json: { code: "color" } })).json()) as {
          values: { channelIds: string[] }[]
        }
      ).values[0]?.channelIds,
    ).toEqual([])

    const removedValue = await facets.values.delete.$post({
      json: { facetCode: "color", code: "crimson" },
    })
    expect(removedValue.status).toBe(200)

    const replaced = await facets.setChannels.$post({ json: { code: "color", channelIds: [] } })
    expect(replaced.status).toBe(200)
    expect(await (await facets.get.$post({ json: { code: "color" } })).json()).toMatchObject({
      channelIds: [],
    })
    expect(
      (await facets.setChannels.$post({ json: { code: "color", channelIds: ["chn_missing"] } }))
        .status,
    ).toBe(400)

    const removed = await facets.delete.$post({ json: { code: "color" } })
    expect(removed.status).toBe(200)
    expect((await facets.get.$post({ json: { code: "color" } })).status).toBe(404)
  })

  it("duplicate codes, unknown channels and bad cursors are domain errors", async () => {
    const h = await harness()
    const facets = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.facets
    const create = (code: string, translations: { lang: string; name: string }[]) =>
      facets.create.$post({ json: { code, translations } })
    expect((await create("color", EN)).status).toBe(200)
    expect((await create("color", EN)).status).toBe(409)
    expect((await create("size", [])).status).toBe(400)
    expect((await facets.list.$post({ json: { cursor: "bad" } })).status).toBe(400)
  })

  it("two channels: another channel's facet and value are invisible and unwritable", async () => {
    const { owner, wholesale } = await twoChannelClients()
    const created = await owner.create.$post({ json: { code: "color", translations: EN } })
    expect(created.status).toBe(200)
    await owner.values.create.$post({
      json: {
        facetCode: "color",
        code: "red",
        translations: [{ lang: "en", name: "Red" }],
      },
    })

    expect((await wholesale.get.$post({ json: { code: "color" } })).status).toBe(404)
    expect(
      (await wholesale.update.$post({ json: { code: "color", patch: { private: true } } })).status,
    ).toBe(404)
    expect(
      (await wholesale.setChannels.$post({ json: { code: "color", channelIds: [] } })).status,
    ).toBe(404)
    expect((await wholesale.delete.$post({ json: { code: "color" } })).status).toBe(404)
    expect(
      (
        await wholesale.values.create.$post({
          json: {
            facetCode: "color",
            code: "blue",
            translations: [{ lang: "en", name: "Blue" }],
          },
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await wholesale.values.update.$post({
          json: { facetCode: "color", code: "red", patch: {} },
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await wholesale.values.setChannels.$post({
          json: { facetCode: "color", code: "red", channelIds: [] },
        })
      ).status,
    ).toBe(404)
    expect(
      (await wholesale.values.delete.$post({ json: { facetCode: "color", code: "red" } })).status,
    ).toBe(404)

    // Its own channel works; adding a channel it holds no permission in does not.
    const own = await wholesale.create.$post({ json: { code: "finish", translations: EN } })
    expect(own.status).toBe(200)
    expect((await wholesale.get.$post({ json: { code: "finish" } })).status).toBe(200)
    expect(
      (
        await wholesale.setChannels.$post({
          json: { code: "finish", channelIds: ["chn_wholesale", "chn_main"] },
        })
      ).status,
    ).toBe(403)
  })

  it("refuses a facet delete that would drop a value of another channel", async () => {
    const { owner, wholesale } = await twoChannelClients()
    expect(
      (await wholesale.create.$post({ json: { code: "size", translations: EN } })).status,
    ).toBe(200)
    const value = { facetCode: "size", code: "xl", translations: EN }
    expect((await wholesale.values.create.$post({ json: value })).status).toBe(200)
    // both the caller's channel and the default one, like a new product
    expect(await (await owner.get.$post({ json: { code: "size" } })).json()).toMatchObject({
      channelIds: ["chn_main", "chn_wholesale"],
    })

    const main = { facetCode: "size", code: "xl", channelIds: ["chn_main"] }
    expect((await owner.values.setChannels.$post({ json: main })).status).toBe(200)
    expect((await wholesale.delete.$post({ json: { code: "size" } })).status).toBe(404)
    expect(
      ((await (await owner.get.$post({ json: { code: "size" } })).json()) as { values: unknown[] })
        .values,
    ).toHaveLength(1)
  })
})

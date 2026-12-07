import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { twoChannels } from "../__testing__/twoChannels"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const EN = [{ lang: "en", name: "Color" }]

describe("admin facet endpoints", () => {
  it("no session 401, and products:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("facets/list", {})).status).toBe(401)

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
    const cookie = pair(cookieOf(login))
    expect((await h.call("facets/list", {}, cookie)).status).toBe(200)
    expect(
      (await h.call("facets/create", { code: "color", translations: EN }, cookie)).status,
    ).toBe(403)
    expect(
      (await h.call("facets/setChannels", { code: "color", channelIds: [] }, cookie)).status,
    ).toBe(403)
    expect((await h.call("facets/delete", { code: "color" }, cookie)).status).toBe(403)
    expect(
      (
        await h.call(
          "facets/values/create",
          { facetCode: "color", code: "red", translations: EN },
          cookie,
        )
      ).status,
    ).toBe(403)
  })

  it("create → get → list → update → values → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const created = await h.call("facets/create", { code: "color", translations: EN }, cookie)
    expect(created.status).toBe(200)
    expect((await created.json()).json).toMatchObject({ ok: true, code: "color" })

    const got = await h.call("facets/get", { code: "color" }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      code: "color",
      private: false,
      translations: EN,
      channelIds: ["chn_main"],
      values: [],
    })

    const listed = await h.call("facets/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect((await listed.json()).json.items.map((i: { code: string }) => i.code)).toEqual(["color"])

    const updated = await h.call(
      "facets/update",
      { code: "color", patch: { private: true, translations: [{ lang: "en", name: "Colour" }] } },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect(
      (await (await h.call("facets/get", { code: "color" }, cookie)).json()).json,
    ).toMatchObject({ private: true, translations: [{ lang: "en", name: "Colour" }] })

    const value = await h.call(
      "facets/values/create",
      { facetCode: "color", code: "red", translations: [{ lang: "en", name: "Red" }] },
      cookie,
    )
    expect(value.status).toBe(200)
    expect((await value.json()).json).toMatchObject({ ok: true, facetCode: "color", code: "red" })

    const valueUpdated = await h.call(
      "facets/values/update",
      {
        facetCode: "color",
        code: "red",
        patch: { code: "crimson", translations: [{ lang: "en", name: "Crimson" }] },
      },
      cookie,
    )
    expect(valueUpdated.status).toBe(200)
    expect(
      (await (await h.call("facets/get", { code: "color" }, cookie)).json()).json.values,
    ).toMatchObject([{ code: "crimson", channelIds: ["chn_main"] }])

    const moved = await h.call(
      "facets/values/setChannels",
      { facetCode: "color", code: "crimson", channelIds: [] },
      cookie,
    )
    expect(moved.status).toBe(200)
    expect(
      (await (await h.call("facets/get", { code: "color" }, cookie)).json()).json.values[0]
        .channelIds,
    ).toEqual([])

    const removedValue = await h.call(
      "facets/values/delete",
      { facetCode: "color", code: "crimson" },
      cookie,
    )
    expect(removedValue.status).toBe(200)

    const replaced = await h.call("facets/setChannels", { code: "color", channelIds: [] }, cookie)
    expect(replaced.status).toBe(200)
    expect(
      (await (await h.call("facets/get", { code: "color" }, cookie)).json()).json.channelIds,
    ).toEqual([])
    expect(
      (await h.call("facets/setChannels", { code: "color", channelIds: ["chn_missing"] }, cookie))
        .status,
    ).toBe(400)

    const removed = await h.call("facets/delete", { code: "color" }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("facets/get", { code: "color" }, cookie)).status).toBe(404)
  })

  it("duplicate codes, unknown channels and bad cursors are domain errors", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    expect(
      (await h.call("facets/create", { code: "color", translations: EN }, cookie)).status,
    ).toBe(200)
    expect(
      (await h.call("facets/create", { code: "color", translations: EN }, cookie)).status,
    ).toBe(409)
    expect((await h.call("facets/create", { code: "size", translations: [] }, cookie)).status).toBe(
      400,
    )
    expect((await h.call("facets/list", { cursor: "bad" }, cookie)).status).toBe(400)
  })

  it("two channels: another channel's facet and value are invisible and unwritable", async () => {
    const { asB, asOwner } = await twoChannels()
    const created = await asOwner("facets/create", { code: "color", translations: EN })
    expect(created.status).toBe(200)
    await asOwner("facets/values/create", {
      facetCode: "color",
      code: "red",
      translations: [{ lang: "en", name: "Red" }],
    })

    expect((await asB("facets/get", { code: "color" })).status).toBe(404)
    expect((await asB("facets/update", { code: "color", patch: { private: true } })).status).toBe(
      404,
    )
    expect((await asB("facets/setChannels", { code: "color", channelIds: [] })).status).toBe(404)
    expect((await asB("facets/delete", { code: "color" })).status).toBe(404)
    expect(
      (
        await asB("facets/values/create", {
          facetCode: "color",
          code: "blue",
          translations: [{ lang: "en", name: "Blue" }],
        })
      ).status,
    ).toBe(404)
    expect(
      (await asB("facets/values/update", { facetCode: "color", code: "red", patch: {} })).status,
    ).toBe(404)
    expect(
      (await asB("facets/values/setChannels", { facetCode: "color", code: "red", channelIds: [] }))
        .status,
    ).toBe(404)
    expect((await asB("facets/values/delete", { facetCode: "color", code: "red" })).status).toBe(
      404,
    )

    // Its own channel works; adding a channel it holds no permission in does not.
    const own = await asB("facets/create", { code: "finish", translations: EN })
    expect(own.status).toBe(200)
    expect((await asB("facets/get", { code: "finish" })).status).toBe(200)
    expect(
      (
        await asB("facets/setChannels", {
          code: "finish",
          channelIds: ["chn_wholesale", "chn_main"],
        })
      ).status,
    ).toBe(403)
  })

  it("refuses a facet delete that would drop a value of another channel", async () => {
    const { asB, asOwner } = await twoChannels()
    expect((await asB("facets/create", { code: "size", translations: EN })).status).toBe(200)
    const value = { facetCode: "size", code: "xl", translations: EN }
    expect((await asB("facets/values/create", value)).status).toBe(200)
    // both the caller's channel and the default one, like a new product
    expect((await asOwner("facets/get", { code: "size" })).body.channelIds).toEqual([
      "chn_main",
      "chn_wholesale",
    ])

    const main = { facetCode: "size", code: "xl", channelIds: ["chn_main"] }
    expect((await asOwner("facets/values/setChannels", main)).status).toBe(200)
    expect((await asB("facets/delete", { code: "size" })).status).toBe(404)
    expect((await asOwner("facets/get", { code: "size" })).body.values).toHaveLength(1)
  })
})

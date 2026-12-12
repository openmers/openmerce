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

const ACTION = { code: "linePercent", args: { bp: 1000 } }

describe("admin promotion endpoints", () => {
  it("no session 401, and promotions:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.promotions
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_promo_reader",
      name: "Reader",
      email: "promo-reader@example.com",
      password: "promo-reader-123",
      role: { code: "promo_reader", permissions: ["promotions:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "promo-reader@example.com",
      password: "promo-reader-123",
    })
    const promotions = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.promotions
    expect((await promotions.list.$post({ json: {} })).status).toBe(200)
    expect((await promotions.create.$post({ json: { name: "x" } })).status).toBe(403)
    expect(
      (await promotions.setChannels.$post({ json: { publicId: "prm_x", channelIds: [] } })).status,
    ).toBe(403)
    expect((await promotions.delete.$post({ json: { publicId: "prm_x" } })).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const promotions = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.promotions

    const created = await promotions.create.$post({ json: { name: "Summer", actions: [ACTION] } })
    expect(created.status).toBe(200)
    const { publicId } = (await created.json()) as { publicId: string }
    expect(publicId).toMatch(/^prm_/)

    const got = await promotions.get.$post({ json: { publicId } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      name: "Summer",
      enabled: true,
      channelIds: ["chn_main"],
      actions: [ACTION],
    })

    const listed = await promotions.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(
      ((await listed.json()) as { items: { publicId: string }[] }).items.map(
        (item) => item.publicId,
      ),
    ).toEqual([publicId])

    const updated = await promotions.update.$post({
      json: { publicId, version: 0, patch: { name: "Winter", enabled: false } },
    })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ version: 1 })
    expect(
      (await promotions.update.$post({ json: { publicId, version: 0, patch: {} } })).status,
    ).toBe(409)

    const replaced = await promotions.setChannels.$post({ json: { publicId, channelIds: [] } })
    expect(replaced.status).toBe(200)
    expect((await promotions.get.$post({ json: { publicId } })).status).toBe(200)
    expect(await (await promotions.get.$post({ json: { publicId } })).json()).toMatchObject({
      channelIds: [],
    })
    expect(
      (await promotions.setChannels.$post({ json: { publicId, channelIds: ["chn_missing"] } }))
        .status,
    ).toBe(400)

    const removed = await promotions.delete.$post({ json: { publicId } })
    expect(removed.status).toBe(200)
    expect((await promotions.get.$post({ json: { publicId } })).status).toBe(404)
  })

  it("unknown condition/action codes and bad cursors are 400", async () => {
    const h = await harness()
    const promotions = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.promotions
    const badRule = await promotions.create.$post({
      json: { name: "Bad", conditions: [{ code: "nope" }] },
    })
    expect(badRule.status).toBe(400)
    expect(await badRule.json()).toMatchObject({ code: "INVALID_INPUT" })
    expect((await promotions.list.$post({ json: { cursor: "bad" } })).status).toBe(400)
  })

  it("duplicate creates a disabled copy with a free coupon code; unknown is 404", async () => {
    const h = await harness()
    const promotions = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.promotions
    const created = await promotions.create.$post({
      json: { name: "Summer", couponCode: "SUMMER", actions: [ACTION] },
    })
    const { publicId } = (await created.json()) as { publicId: string }

    const copied = await promotions.duplicate.$post({ json: { publicId } })
    expect(copied.status).toBe(200)
    const copy = (await copied.json()) as { publicId: string }
    expect(copy.publicId).not.toBe(publicId)
    expect(
      await (await promotions.get.$post({ json: { publicId: copy.publicId } })).json(),
    ).toMatchObject({
      name: "Summer (copy)",
      enabled: false,
      couponCode: "SUMMER-COPY",
      used: 0,
      channelIds: ["chn_main"],
    })
    expect((await promotions.duplicate.$post({ json: { publicId: "prm_missing" } })).status).toBe(
      404,
    )
  })
})

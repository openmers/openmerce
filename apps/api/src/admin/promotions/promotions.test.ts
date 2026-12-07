import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const ACTION = { code: "linePercent", args: { bp: 1000 } }

describe("admin promotion endpoints", () => {
  it("no session 401, and promotions:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("promotions/list", {})).status).toBe(401)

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
    const cookie = pair(cookieOf(login))
    expect((await h.call("promotions/list", {}, cookie)).status).toBe(200)
    expect((await h.call("promotions/create", { name: "x" }, cookie)).status).toBe(403)
    expect(
      (await h.call("promotions/setChannels", { publicId: "prm_x", channelIds: [] }, cookie))
        .status,
    ).toBe(403)
    expect((await h.call("promotions/delete", { publicId: "prm_x" }, cookie)).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const created = await h.call("promotions/create", { name: "Summer", actions: [ACTION] }, cookie)
    expect(created.status).toBe(200)
    const { publicId } = (await created.json()).json as { publicId: string }
    expect(publicId).toMatch(/^prm_/)

    const got = await h.call("promotions/get", { publicId }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      name: "Summer",
      enabled: true,
      channelIds: ["chn_main"],
      actions: [ACTION],
    })

    const listed = await h.call("promotions/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect(
      (await listed.json()).json.items.map((item: { publicId: string }) => item.publicId),
    ).toEqual([publicId])

    const updated = await h.call(
      "promotions/update",
      { publicId, version: 0, patch: { name: "Winter", enabled: false } },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect((await updated.json()).json).toMatchObject({ version: 1 })
    expect(
      (await h.call("promotions/update", { publicId, version: 0, patch: {} }, cookie)).status,
    ).toBe(409)

    const replaced = await h.call("promotions/setChannels", { publicId, channelIds: [] }, cookie)
    expect(replaced.status).toBe(200)
    expect((await h.call("promotions/get", { publicId }, cookie)).status).toBe(200)
    expect(
      (await (await h.call("promotions/get", { publicId }, cookie)).json()).json.channelIds,
    ).toEqual([])
    expect(
      (await h.call("promotions/setChannels", { publicId, channelIds: ["chn_missing"] }, cookie))
        .status,
    ).toBe(400)

    const removed = await h.call("promotions/delete", { publicId }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("promotions/get", { publicId }, cookie)).status).toBe(404)
  })

  it("unknown condition/action codes and bad cursors are 400", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const badRule = await h.call(
      "promotions/create",
      { name: "Bad", conditions: [{ code: "nope" }] },
      cookie,
    )
    expect(badRule.status).toBe(400)
    expect((await badRule.json()).json.code).toBe("INVALID_INPUT")
    expect((await h.call("promotions/list", { cursor: "bad" }, cookie)).status).toBe(400)
  })
})

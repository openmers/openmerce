import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const METHOD = {
  name: "Flat",
  calculatorCode: "flat",
  calculatorArgs: { amount: 500 },
  taxCategoryCode: "standard",
}

describe("admin shipping method endpoints", () => {
  it("no session 401, and settings:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("shippingMethods/list", {})).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_ship_reader",
      name: "Reader",
      email: "ship-reader@example.com",
      password: "ship-reader-123",
      role: { code: "ship_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "ship-reader@example.com",
      password: "ship-reader-123",
    })
    const cookie = pair(cookieOf(login))
    expect((await h.call("shippingMethods/list", {}, cookie)).status).toBe(200)
    expect((await h.call("shippingMethods/create", METHOD, cookie)).status).toBe(403)
    expect(
      (await h.call("shippingMethods/setChannels", { publicId: "shm_x", channelIds: [] }, cookie))
        .status,
    ).toBe(403)
    expect((await h.call("shippingMethods/delete", { publicId: "shm_x" }, cookie)).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const created = await h.call("shippingMethods/create", METHOD, cookie)
    expect(created.status).toBe(200)
    const { publicId } = (await created.json()).json as { publicId: string }
    expect(publicId).toMatch(/^shm_/)

    const got = await h.call("shippingMethods/get", { publicId }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      name: "Flat",
      calculatorCode: "flat",
      calculatorArgs: { amount: 500 },
      taxCategoryCode: "standard",
      channelIds: ["chn_main"],
    })

    const listed = await h.call("shippingMethods/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect(
      (await listed.json()).json.items.map((item: { publicId: string }) => item.publicId),
    ).toEqual([publicId])

    const updated = await h.call(
      "shippingMethods/update",
      { publicId, patch: { name: "Express", calculatorArgs: { amount: 900 } } },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect(
      (await (await h.call("shippingMethods/get", { publicId }, cookie)).json()).json,
    ).toMatchObject({ name: "Express", calculatorArgs: { amount: 900 } })

    const replaced = await h.call(
      "shippingMethods/setChannels",
      { publicId, channelIds: [] },
      cookie,
    )
    expect(replaced.status).toBe(200)
    expect(
      (await (await h.call("shippingMethods/get", { publicId }, cookie)).json()).json.channelIds,
    ).toEqual([])
    expect(
      (
        await h.call(
          "shippingMethods/setChannels",
          { publicId, channelIds: ["chn_missing"] },
          cookie,
        )
      ).status,
    ).toBe(400)

    const removed = await h.call("shippingMethods/delete", { publicId }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("shippingMethods/get", { publicId }, cookie)).status).toBe(404)
  })

  it("an unknown calculator or invalid arguments is 400 INVALID_INPUT", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const bad = await h.call(
      "shippingMethods/create",
      { ...METHOD, calculatorCode: "nope" },
      cookie,
    )
    expect(bad.status).toBe(400)
    expect((await bad.json()).json.code).toBe("INVALID_INPUT")
    expect((await h.call("shippingMethods/list", { cursor: "bad" }, cookie)).status).toBe(400)
  })
})

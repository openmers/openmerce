import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, OWNER, pair, setupAndLogin } from "../products/__testing__/harness"

const METHOD = {
  code: "cod",
  name: "Cash on delivery",
  handlerCode: "cashOnDelivery",
  handlerArgs: { fee: 0 },
}

describe("admin payment method endpoints", () => {
  it("no session 401, and settings:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("paymentMethods/list", {})).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_pay_reader",
      name: "Reader",
      email: "pay-reader@example.com",
      password: "pay-reader-123",
      role: { code: "pay_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "pay-reader@example.com",
      password: "pay-reader-123",
    })
    const cookie = pair(cookieOf(login))
    expect((await h.call("paymentMethods/list", {}, cookie)).status).toBe(200)
    expect((await h.call("paymentMethods/create", METHOD, cookie)).status).toBe(403)
    expect(
      (await h.call("paymentMethods/setChannels", { code: "cod", channelIds: [] }, cookie)).status,
    ).toBe(403)
    expect((await h.call("paymentMethods/delete", { code: "cod" }, cookie)).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const created = await h.call("paymentMethods/create", METHOD, cookie)
    expect(created.status).toBe(200)
    expect((await created.json()).json).toMatchObject({ ok: true, code: "cod" })

    const got = await h.call("paymentMethods/get", { code: "cod" }, cookie)
    expect(got.status).toBe(200)
    expect((await got.json()).json).toMatchObject({
      code: "cod",
      name: "Cash on delivery",
      handlerCode: "cashOnDelivery",
      handlerArgs: { fee: 0 },
      checkerCode: null,
      enabled: true,
      channelIds: ["chn_main"],
    })

    const listed = await h.call("paymentMethods/list", { limit: 10 }, cookie)
    expect(listed.status).toBe(200)
    expect((await listed.json()).json.items.map((item: { code: string }) => item.code)).toEqual([
      "cod",
    ])

    const updated = await h.call(
      "paymentMethods/update",
      { code: "cod", patch: { name: "Cash", enabled: false } },
      cookie,
    )
    expect(updated.status).toBe(200)
    expect(
      (await (await h.call("paymentMethods/get", { code: "cod" }, cookie)).json()).json,
    ).toMatchObject({ name: "Cash", enabled: false })

    const replaced = await h.call(
      "paymentMethods/setChannels",
      { code: "cod", channelIds: [] },
      cookie,
    )
    expect(replaced.status).toBe(200)
    expect(
      (await (await h.call("paymentMethods/get", { code: "cod" }, cookie)).json()).json.channelIds,
    ).toEqual([])
    expect(
      (
        await h.call(
          "paymentMethods/setChannels",
          { code: "cod", channelIds: ["chn_missing"] },
          cookie,
        )
      ).status,
    ).toBe(400)

    const removed = await h.call("paymentMethods/delete", { code: "cod" }, cookie)
    expect(removed.status).toBe(200)
    expect((await h.call("paymentMethods/get", { code: "cod" }, cookie)).status).toBe(404)
  })

  it("an unknown handler, a secret-looking arg or a bad cursor is 400", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)

    const badHandler = await h.call(
      "paymentMethods/create",
      { ...METHOD, handlerCode: "nope" },
      cookie,
    )
    expect(badHandler.status).toBe(400)
    expect((await badHandler.json()).json.code).toBe("INVALID_INPUT")

    const secret = await h.call(
      "paymentMethods/create",
      { ...METHOD, code: "cod-secret", handlerArgs: { fee: 0, apiToken: "x" } },
      cookie,
    )
    expect(secret.status).toBe(400)
    expect((await secret.json()).json.code).toBe("INVALID_INPUT")
    expect((await h.call("paymentMethods/list", { cursor: "bad" }, cookie)).status).toBe(400)
  })
})

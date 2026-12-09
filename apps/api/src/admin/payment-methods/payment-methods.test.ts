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
    const anonymous = rpcTestClient(h.app, HOST).admin.paymentMethods
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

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
    const methods = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.paymentMethods
    expect((await methods.list.$post({ json: {} })).status).toBe(200)
    expect((await methods.create.$post({ json: METHOD })).status).toBe(403)
    expect(
      (await methods.setChannels.$post({ json: { code: "cod", channelIds: [] } })).status,
    ).toBe(403)
    expect((await methods.delete.$post({ json: { code: "cod" } })).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const methods = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.paymentMethods

    const created = await methods.create.$post({ json: METHOD })
    expect(created.status).toBe(200)
    expect(await created.json()).toMatchObject({ ok: true, code: "cod" })

    const got = await methods.get.$post({ json: { code: "cod" } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      code: "cod",
      name: "Cash on delivery",
      handlerCode: "cashOnDelivery",
      handlerArgs: { fee: 0 },
      checkerCode: null,
      enabled: true,
      channelIds: ["chn_main"],
    })

    const listed = await methods.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(
      ((await listed.json()) as { items: { code: string }[] }).items.map((item) => item.code),
    ).toEqual(["cod"])

    const updated = await methods.update.$post({
      json: { code: "cod", patch: { name: "Cash", enabled: false } },
    })
    expect(updated.status).toBe(200)
    expect(await (await methods.get.$post({ json: { code: "cod" } })).json()).toMatchObject({
      name: "Cash",
      enabled: false,
    })

    const replaced = await methods.setChannels.$post({ json: { code: "cod", channelIds: [] } })
    expect(replaced.status).toBe(200)
    expect(await (await methods.get.$post({ json: { code: "cod" } })).json()).toMatchObject({
      channelIds: [],
    })
    expect(
      (await methods.setChannels.$post({ json: { code: "cod", channelIds: ["chn_missing"] } }))
        .status,
    ).toBe(400)

    const removed = await methods.delete.$post({ json: { code: "cod" } })
    expect(removed.status).toBe(200)
    expect((await methods.get.$post({ json: { code: "cod" } })).status).toBe(404)
  })

  it("an unknown handler, a secret-looking arg or a bad cursor is 400", async () => {
    const h = await harness()
    const methods = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.paymentMethods

    const badHandler = await methods.create.$post({ json: { ...METHOD, handlerCode: "nope" } })
    expect(badHandler.status).toBe(400)
    expect(await badHandler.json()).toMatchObject({ code: "INVALID_INPUT" })

    const secret = await methods.create.$post({
      json: { ...METHOD, code: "cod-secret", handlerArgs: { fee: 0, apiToken: "x" } },
    })
    expect(secret.status).toBe(400)
    expect(await secret.json()).toMatchObject({ code: "INVALID_INPUT" })
    expect((await methods.list.$post({ json: { cursor: "bad" } })).status).toBe(400)
  })
})

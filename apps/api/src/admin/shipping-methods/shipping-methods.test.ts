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
  name: "Flat",
  calculatorCode: "flat",
  calculatorArgs: { amount: 500 },
  taxCategoryCode: "standard",
}

describe("admin shipping method endpoints", () => {
  it("no session 401, and settings:write is required for writes", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.shippingMethods
    expect((await anonymous.list.$post({ json: {} })).status).toBe(401)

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
    const methods = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.shippingMethods
    expect((await methods.list.$post({ json: {} })).status).toBe(200)
    expect((await methods.create.$post({ json: METHOD })).status).toBe(403)
    expect(
      (await methods.setChannels.$post({ json: { publicId: "shm_x", channelIds: [] } })).status,
    ).toBe(403)
    expect((await methods.delete.$post({ json: { publicId: "shm_x" } })).status).toBe(403)
  })

  it("create → get → list → update → setChannels → delete", async () => {
    const h = await harness()
    const methods = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.shippingMethods

    const created = await methods.create.$post({ json: METHOD })
    expect(created.status).toBe(200)
    const { publicId } = (await created.json()) as { publicId: string }
    expect(publicId).toMatch(/^shm_/)

    const got = await methods.get.$post({ json: { publicId } })
    expect(got.status).toBe(200)
    expect(await got.json()).toMatchObject({
      name: "Flat",
      calculatorCode: "flat",
      calculatorArgs: { amount: 500 },
      taxCategoryCode: "standard",
      channelIds: ["chn_main"],
    })

    const listed = await methods.list.$post({ json: { limit: 10 } })
    expect(listed.status).toBe(200)
    expect(
      ((await listed.json()) as { items: { publicId: string }[] }).items.map(
        (item) => item.publicId,
      ),
    ).toEqual([publicId])

    const updated = await methods.update.$post({
      json: { publicId, patch: { name: "Express", calculatorArgs: { amount: 900 } } },
    })
    expect(updated.status).toBe(200)
    expect(await (await methods.get.$post({ json: { publicId } })).json()).toMatchObject({
      name: "Express",
      calculatorArgs: { amount: 900 },
    })

    const replaced = await methods.setChannels.$post({ json: { publicId, channelIds: [] } })
    expect(replaced.status).toBe(200)
    expect(await (await methods.get.$post({ json: { publicId } })).json()).toMatchObject({
      channelIds: [],
    })
    expect(
      (await methods.setChannels.$post({ json: { publicId, channelIds: ["chn_missing"] } })).status,
    ).toBe(400)

    const removed = await methods.delete.$post({ json: { publicId } })
    expect(removed.status).toBe(200)
    expect((await methods.get.$post({ json: { publicId } })).status).toBe(404)
  })

  it("an unknown calculator or invalid arguments is 400 INVALID_INPUT", async () => {
    const h = await harness()
    const methods = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.shippingMethods
    const bad = await methods.create.$post({ json: { ...METHOD, calculatorCode: "nope" } })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({ code: "INVALID_INPUT" })
    expect((await methods.list.$post({ json: { cursor: "bad" } })).status).toBe(400)
  })
})

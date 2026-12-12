import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "../products/__testing__/harness"

describe("admin cart reminder settings", () => {
  it("is off by default, updates per channel and validates the delay", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const carts = rpcTestClient(h.app, HOST, cookie).admin.carts

    const initial = await carts.reminder.get.$post({ json: {} })
    expect(await initial.json()).toEqual({ enabled: false, delayHours: 24 })

    const updated = await carts.reminder.update.$post({ json: { enabled: true, delayHours: 6 } })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toEqual({ enabled: true, delayHours: 6 })
    expect(await (await carts.reminder.get.$post({ json: {} })).json()).toEqual({
      enabled: true,
      delayHours: 6,
    })

    expect((await carts.reminder.update.$post({ json: { delayHours: 0 } })).status).toBe(400)
    expect((await carts.reminder.update.$post({ json: { delayHours: 169 } })).status).toBe(400)
    expect(
      (await rpcTestClient(h.app, HOST).admin.carts.reminder.get.$post({ json: {} })).status,
    ).toBe(401)
  })
})

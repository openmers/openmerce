import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "../products/__testing__/harness"
import { addCustomer, addReportOrder } from "./__testing__/reportSeed"
import { addChannel, body, mainChannel } from "./__testing__/seed"

type NewReturningBody = {
  currencies: {
    currency: string
    newCustomers: number
    newOrders: number
    newTotal: number
    returningCustomers: number
    returningOrders: number
    returningTotal: number
  }[]
}

const DAY = Date.UTC(2026, 0, 10, 12)
const EARLIER = Date.UTC(2025, 11, 1, 12)
const RANGE = { from: "2026-01-10", to: "2026-01-10" }

function seedOrders(h: Awaited<ReturnType<typeof harness>>) {
  const main = mainChannel(h)
  const beta = addChannel(h, "chn_beta", "beta")
  const fresh = addCustomer(h, "cus_a", "a@example.com")
  const loyal = addCustomer(h, "cus_b", "b@example.com")
  const order = (publicId: string, channelId: number, customerId: number, totalGross: number) =>
    addReportOrder(h, { publicId, channelId, customerId, totalGross, placedAt: DAY })
  order("ord_1", main, fresh, 1000)
  addReportOrder(h, {
    publicId: "ord_old",
    channelId: main,
    customerId: loyal,
    totalGross: 500,
    placedAt: EARLIER,
  })
  order("ord_2", main, loyal, 2500)
  // first order in the beta channel, so the loyal customer is new there
  order("ord_beta", beta, loyal, 4000)
}

describe("admin reports new vs returning customers", () => {
  it("splits customers by their first paid order in the request channel", async () => {
    const h = await harness()
    seedOrders(h)
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports

    const view = await body<NewReturningBody>(await reports.newReturning.$post({ json: RANGE }))
    expect(view.currencies).toEqual([
      {
        currency: "USD",
        newCustomers: 1,
        newOrders: 1,
        newTotal: 1000,
        returningCustomers: 1,
        returningOrders: 1,
        returningTotal: 2500,
      },
    ])

    const res = await h.app.request("http://shop.test/rpc/admin/reports/newReturning", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-openmers-channel": "beta" },
      body: JSON.stringify(RANGE),
    })
    const beta = await body<NewReturningBody>(res)
    expect(beta.currencies[0]).toMatchObject({
      newCustomers: 1,
      newTotal: 4000,
      returningCustomers: 0,
    })
  })

  it("rejects an invalid range and requires reports:read", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports
    const reversed = await reports.newReturning.$post({
      json: { from: "2026-01-10", to: "2026-01-09" },
    })
    expect(reversed.status).toBe(400)

    const anonymous = rpcTestClient(h.app, HOST).admin.reports
    expect((await anonymous.newReturning.$post({ json: RANGE })).status).toBe(401)
  })
})

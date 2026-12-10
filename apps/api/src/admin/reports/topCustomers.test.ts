import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "../products/__testing__/harness"
import { addCustomer, addReportOrder } from "./__testing__/reportSeed"
import { addChannel, body, mainChannel } from "./__testing__/seed"

type TopCustomersBody = {
  currencies: {
    currency: string
    items: {
      customerPublicId: string
      displayName: string
      orderCount: number
      total: number
    }[]
  }[]
}

const DAY = Date.UTC(2026, 0, 10, 12)
const RANGE = { from: "2026-01-10", to: "2026-01-10" }

function seedOrders(h: Awaited<ReturnType<typeof harness>>) {
  const main = mainChannel(h)
  const beta = addChannel(h, "chn_beta", "beta")
  const alice = addCustomer(h, "cus_alice", "alice@example.com", "Alice", "Smith")
  const bob = addCustomer(h, "cus_bob", "bob@example.com", "Bob", null)
  const anon = addCustomer(h, "cus_anon", "anon@example.com")
  const cancelled = addCustomer(h, "cus_cancel", "cancel@example.com")
  const refunded = addCustomer(h, "cus_refund", "refund@example.com")

  const order = (publicId: string, channelId: number, customerId: number, totalGross: number) =>
    addReportOrder(h, { publicId, channelId, customerId, totalGross, placedAt: DAY })

  order("ord_a1", main, alice, 1000)
  order("ord_a2", main, alice, 2500)
  order("ord_b1", main, bob, 5000)
  order("ord_c1", main, anon, 700)
  addReportOrder(h, {
    publicId: "ord_a_eur",
    channelId: main,
    customerId: alice,
    currency: "EUR",
    totalGross: 800,
    placedAt: DAY,
  })
  addReportOrder(h, {
    publicId: "ord_cancel",
    channelId: main,
    customerId: cancelled,
    totalGross: 9000,
    state: "cancelled",
    placedAt: DAY,
  })
  addReportOrder(h, {
    publicId: "ord_refund",
    channelId: main,
    customerId: refunded,
    totalGross: 9000,
    paymentStatus: "refunded",
    placedAt: DAY,
  })
  addReportOrder(h, {
    publicId: "ord_beta",
    channelId: beta,
    customerId: bob,
    totalGross: 9999,
    placedAt: DAY,
  })
  return { main, beta }
}

describe("admin reports top customers", () => {
  it("ranks paid orders per currency, excluding cancelled and fully refunded orders", async () => {
    const h = await harness()
    seedOrders(h)
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports

    const view = await body<TopCustomersBody>(await reports.topCustomers.$post({ json: RANGE }))
    expect(view.currencies.map((row) => row.currency)).toEqual(["EUR", "USD"])
    const usd = view.currencies.find((row) => row.currency === "USD")
    expect(usd?.items.map((item) => item.customerPublicId)).toEqual([
      "cus_bob",
      "cus_alice",
      "cus_anon",
    ])
    expect(usd?.items[0]).toEqual({
      customerPublicId: "cus_bob",
      displayName: "Bob",
      orderCount: 1,
      total: 5000,
    })
    expect(usd?.items[1]).toMatchObject({ displayName: "Alice Smith", orderCount: 2, total: 3500 })
    expect(usd?.items[2]?.displayName).toBe("anon@example.com")
    expect(view.currencies.find((row) => row.currency === "EUR")?.items[0]?.total).toBe(800)
  })

  it("respects the limit and the request channel", async () => {
    const h = await harness()
    seedOrders(h)
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports

    const limited = await body<TopCustomersBody>(
      await reports.topCustomers.$post({ json: { ...RANGE, limit: 1 } }),
    )
    expect(limited.currencies.find((row) => row.currency === "USD")?.items).toEqual([
      { customerPublicId: "cus_bob", displayName: "Bob", orderCount: 1, total: 5000 },
    ])

    const res = await h.app.request("http://shop.test/rpc/admin/reports/topCustomers", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-openmers-channel": "beta" },
      body: JSON.stringify(RANGE),
    })
    const beta = await body<TopCustomersBody>(res)
    expect(beta.currencies[0]?.items).toEqual([
      { customerPublicId: "cus_bob", displayName: "Bob", orderCount: 1, total: 9999 },
    ])
  })

  it("requires reports:read", async () => {
    const h = await harness()
    await setupAndLogin(h)
    const anonymous = rpcTestClient(h.app, HOST).admin.reports
    expect((await anonymous.topCustomers.$post({ json: RANGE })).status).toBe(401)
  })
})

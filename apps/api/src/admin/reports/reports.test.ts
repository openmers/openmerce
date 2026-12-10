import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { cookieOf, HOST, harness, NOW, pair, setupAndLogin } from "../products/__testing__/harness"
import {
  addChannel,
  addOrder,
  addSales,
  addVariant,
  body,
  mainChannel,
  type OverviewBody,
  type TopBody,
} from "./__testing__/seed"

describe("admin reports", () => {
  it("keeps two currencies separate and returns the previous equal-length period", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const channel = mainChannel(h)
    addSales(h, {
      day: "2026-01-10",
      channelId: channel,
      currency: "USD",
      orderCount: 1,
      gross: 2400,
      net: 2000,
    })
    addSales(h, {
      day: "2026-01-09",
      channelId: channel,
      currency: "USD",
      orderCount: 2,
      gross: 5000,
    })
    addSales(h, {
      day: "2026-01-10",
      channelId: channel,
      currency: "EUR",
      orderCount: 3,
      gross: 900,
    })

    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports
    const view = await body<OverviewBody>(
      await reports.overview.$post({ json: { from: "2026-01-10", to: "2026-01-11" } }),
    )
    expect(view.currencies.map((row) => row.currency)).toEqual(["EUR", "USD"])
    const usd = view.currencies.find((row) => row.currency === "USD")
    expect(usd?.current.orderCount).toBe(1)
    expect(usd?.current.gross).toBe(2400)
    expect(usd?.previous.orderCount).toBe(2)
    expect(usd?.previous.gross).toBe(5000)
    expect(usd?.days.find((day) => day.day === "2026-01-10")?.gross).toBe(2400)
    expect(usd?.days.find((day) => day.day === "2026-01-11")?.gross).toBe(0)
    expect(view.currencies.find((row) => row.currency === "EUR")?.current.gross).toBe(900)
  })

  it("scopes every read to the request channel", async () => {
    const h = await harness()
    const beta = addChannel(h, "chn_beta", "beta")
    const cookie = await setupAndLogin(h)
    addSales(h, { day: "2026-01-10", channelId: mainChannel(h), currency: "USD", gross: 100 })
    addSales(h, { day: "2026-01-10", channelId: beta, currency: "USD", gross: 700 })
    const res = await h.app.request("http://shop.test/rpc/admin/reports/overview", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-openmers-channel": "beta" },
      body: JSON.stringify({ from: "2026-01-10", to: "2026-01-10" }),
    })
    const view = await body<OverviewBody>(res)
    expect(view.currencies[0]?.current.gross).toBe(700)
  })

  it("rejects a reversed, over-long or impossible range", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports
    const cases = [
      { from: "2026-01-11", to: "2026-01-10" },
      { from: "2026-01-01", to: "2027-01-02" },
      { from: "2026-02-31", to: "2026-03-01" },
    ]
    for (const input of cases) {
      expect((await reports.overview.$post({ json: input })).status).toBe(400)
      expect((await reports.topProducts.$post({ json: input })).status).toBe(400)
    }
  })

  it("lists top variants per currency with public identity and no internal id", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const channel = mainChannel(h)
    const low = addVariant(h, "var_low", "prd_low", "SKU-LOW")
    const high = addVariant(h, "var_high", "prd_high", "SKU-HIGH")
    const insert = h.sqlite.write.prepare(
      `INSERT INTO stats_daily_products (day, channel_id, currency, variant_id, quantity,
         net_amount, refunded_quantity) VALUES ('2026-01-10', ?, 'USD', ?, ?, ?, ?)`,
    )
    insert.run(channel, low, 1, 500, 0)
    insert.run(channel, high, 3, 3000, 1)

    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports
    const res = await reports.topProducts.$post({
      json: { from: "2026-01-10", to: "2026-01-10" },
    })
    const view = await body<TopBody>(res)
    expect(view.currencies[0]?.items.map((item) => item.sku)).toEqual(["SKU-HIGH", "SKU-LOW"])
    expect(view.currencies[0]?.items[0]).toMatchObject({
      variantPublicId: "var_high",
      productName: "Product prd_high",
      variantName: "Medium",
      quantity: 3,
      netAmount: 3000,
      refundedQuantity: 1,
    })
    expect(JSON.stringify(view)).not.toContain("variantId")
  })

  it("requires reports:read to read and settings:write to rebuild", async () => {
    const h = await harness()
    await setupAndLogin(h)
    const anonymous = rpcTestClient(h.app, HOST).admin.reports
    expect(
      (await anonymous.overview.$post({ json: { from: "2026-01-10", to: "2026-01-10" } })).status,
    ).toBe(401)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_reader",
      name: "Reader",
      email: "reader@example.com",
      password: "reader-pass-123",
      role: { code: "report_reader", permissions: ["reports:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "reader@example.com",
      password: "reader-pass-123",
    })
    const reports = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.reports
    expect(
      (await reports.overview.$post({ json: { from: "2026-01-10", to: "2026-01-10" } })).status,
    ).toBe(200)
    expect((await reports.rebuild.$post({ json: {} })).status).toBe(403)
  })

  it("enqueues a rebuild event and audits the request", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const channel = mainChannel(h)
    addOrder(h, channel)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports
    const res = await reports.rebuild.$post({ json: {} })
    expect(res.status).toBe(200)
    expect(await body<boolean>(res)).toBe(true)

    const event = h.sqlite.write
      .prepare("SELECT event, payload FROM outbox WHERE event = 'report.rebuild'")
      .get() as { event: string; payload: string }
    expect(JSON.parse(event.payload)).toMatchObject({ channelId: channel })
    const audit = h.sqlite.write
      .prepare("SELECT request_id FROM audit_log WHERE entity_type = 'report_rebuild'")
      .get() as { request_id: string } | undefined
    expect(audit?.request_id).toBeTruthy()
  })
})

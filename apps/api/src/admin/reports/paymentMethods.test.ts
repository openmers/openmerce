import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, NOW, setupAndLogin } from "../products/__testing__/harness"
import { addCustomer, addReportOrder } from "./__testing__/reportSeed"
import { addChannel, body, mainChannel } from "./__testing__/seed"

type PaymentMethodsBody = {
  currencies: {
    currency: string
    items: { methodCode: string; methodName: string; orderCount: number; total: number }[]
  }[]
}

const DAY = Date.UTC(2026, 0, 10, 12)
const RANGE = { from: "2026-01-10", to: "2026-01-10" }

function seedPayments(h: Awaited<ReturnType<typeof harness>>) {
  const main = mainChannel(h)
  const beta = addChannel(h, "chn_beta", "beta")
  const customer = addCustomer(h, "cus_a", "a@example.com")
  const methodId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES ('card', 'Card', 0, 'fake', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  const paid = (publicId: string, channelId: number, amount: number, paymentStatus = "paid") => {
    addReportOrder(h, {
      publicId,
      channelId,
      customerId: customer,
      totalGross: amount,
      paymentStatus,
      placedAt: DAY,
    })
    h.sqlite.write
      .prepare(
        `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
           created_at, updated_at)
         VALUES (?, (SELECT id FROM orders WHERE public_id = ?), ?, ?, 'USD', 'settled', ?, ?)`,
      )
      .run(`pay_${publicId}`, publicId, methodId, amount, NOW, NOW)
  }
  paid("ord_1", main, 1000)
  paid("ord_2", main, 2500)
  paid("ord_refunded", main, 9000, "refunded")
  paid("ord_beta", beta, 4000)
}

describe("admin reports payment methods", () => {
  it("groups paid revenue by payment method in the request channel", async () => {
    const h = await harness()
    seedPayments(h)
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports

    const view = await body<PaymentMethodsBody>(await reports.paymentMethods.$post({ json: RANGE }))
    expect(view.currencies).toEqual([
      {
        currency: "USD",
        items: [{ methodCode: "card", methodName: "Card", orderCount: 2, total: 3500 }],
      },
    ])

    const res = await h.app.request("http://shop.test/rpc/admin/reports/paymentMethods", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-openmers-channel": "beta" },
      body: JSON.stringify(RANGE),
    })
    const beta = await body<PaymentMethodsBody>(res)
    expect(beta.currencies[0]?.items).toEqual([
      { methodCode: "card", methodName: "Card", orderCount: 1, total: 4000 },
    ])
  })

  it("rejects an invalid range and requires reports:read", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const reports = rpcTestClient(h.app, HOST, cookie).admin.reports
    const reversed = await reports.paymentMethods.$post({
      json: { from: "2026-01-10", to: "2026-01-09" },
    })
    expect(reversed.status).toBe(400)

    const anonymous = rpcTestClient(h.app, HOST).admin.reports
    expect((await anonymous.paymentMethods.$post({ json: RANGE })).status).toBe(401)
  })
})

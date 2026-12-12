import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { DAY, NOW, seed } from "./__testing__/fixtures"
import { insertOrder } from "./__testing__/orderRows"
import { reportPaymentMethods } from "./admin/paymentMethods"

describeOnTargets("payment method sales", (getDb) => {
  it("sums settled payments per method and currency for paid, non-cancelled orders", async () => {
    const db = getDb()
    const s = seed(db)
    const platform = sqlitePlatform(db)
    const card = Number(
      db
        .prepare(
          `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
           VALUES ('card', 'Card', 1, 'fake', ?, ?)`,
        )
        .run(NOW, NOW).lastInsertRowid,
    )
    let n = 0
    const order = (currency: string, state?: string) => {
      n += 1
      const total = { subtotalNet: 0, taxTotal: 0, totalGross: 0, shippingTotal: 0 }
      return insertOrder(db, s, {
        publicId: `ord_${n}`,
        number: `N-${n}`,
        currency,
        ...total,
        state,
      })
    }
    const pay = (
      orderId: number,
      methodId: number,
      amount: number,
      currency = "USD",
      st = "settled",
    ) =>
      db
        .prepare(
          `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
             created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(`pay_${orderId}_${amount}_${st}`, orderId, methodId, amount, currency, st, NOW, NOW)

    const a = order("USD")
    pay(a, s.method, 1000)
    pay(a, card, 500) // split payment counts the order under both methods
    pay(order("USD"), card, 3000)
    pay(order("USD"), card, 9000, "USD", "declined")
    pay(order("USD", "cancelled"), card, 7000)
    pay(order("EUR"), card, 800, "EUR")

    const view = await reportPaymentMethods(platform, s.channel, { from: DAY, to: DAY })
    expect(view.currencies).toEqual([
      {
        currency: "EUR",
        items: [{ methodCode: "card", methodName: "Card", orderCount: 1, total: 800 }],
      },
      {
        currency: "USD",
        items: [
          { methodCode: "card", methodName: "Card", orderCount: 2, total: 3500 },
          { methodCode: "fake", methodName: "Fake", orderCount: 1, total: 1000 },
        ],
      },
    ])

    // placed_at is 2026-01-02 in the channel timezone, so the UTC day before is empty
    const before = await reportPaymentMethods(platform, s.channel, {
      from: "2026-01-01",
      to: "2026-01-01",
    })
    expect(before.currencies).toEqual([])
  })
})

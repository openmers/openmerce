import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { DAY, NOW, seed } from "./__testing__/fixtures"
import { insertOrder } from "./__testing__/orderRows"
import { reportNewReturning } from "./admin/newReturning"

const EARLIER = NOW - 30 * 24 * 60 * 60 * 1000

describeOnTargets("new vs returning customers", (getDb) => {
  it("splits range customers by their first qualifying order, per currency", async () => {
    const db = getDb()
    const s = seed(db)
    const platform = sqlitePlatform(db)
    const customer = (email: string) =>
      Number(
        db
          .prepare(
            `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
             VALUES (?, ?, ?, 'checkout', ?, ?)`,
          )
          .run(`cus_${email}`, email, email, NOW, NOW).lastInsertRowid,
      )
    let n = 0
    const order = (
      customerId: number,
      totalGross: number,
      opts: { currency?: string; at?: number; state?: string; paymentStatus?: string } = {},
    ) => {
      n += 1
      const id = insertOrder(db, s, {
        publicId: `ord_${n}`,
        number: `N-${n}`,
        currency: opts.currency ?? "USD",
        subtotalNet: totalGross,
        taxTotal: 0,
        totalGross,
        shippingTotal: 0,
        state: opts.state,
      })
      db.prepare(
        "UPDATE orders SET customer_id = ?, placed_at = ?, payment_status = ? WHERE id = ?",
      ).run(customerId, opts.at ?? NOW, opts.paymentStatus ?? "paid", id)
    }

    const fresh = s.customer
    const loyal = customer("b@example.com")
    const lapsed = customer("c@example.com")
    const euro = customer("d@example.com")

    order(fresh, 1000)
    order(fresh, 500) // two orders in range, still one new customer
    order(loyal, 2000, { at: EARLIER })
    order(loyal, 3000)
    // earlier orders that do not qualify keep the customer new
    order(lapsed, 9000, { at: EARLIER, state: "cancelled" })
    order(lapsed, 9000, { at: EARLIER, paymentStatus: "refunded" })
    order(lapsed, 700)
    order(euro, 800, { currency: "EUR" })
    order(loyal, 4000, { paymentStatus: "awaiting" }) // unpaid in range is ignored

    const view = await reportNewReturning(platform, s.channel, { from: DAY, to: DAY })
    expect(view.currencies).toEqual([
      {
        currency: "EUR",
        newCustomers: 1,
        newOrders: 1,
        newTotal: 800,
        returningCustomers: 0,
        returningOrders: 0,
        returningTotal: 0,
      },
      {
        currency: "USD",
        newCustomers: 2,
        newOrders: 3,
        newTotal: 2200,
        returningCustomers: 1,
        returningOrders: 1,
        returningTotal: 3000,
      },
    ])

    const before = await reportNewReturning(platform, s.channel, {
      from: "2026-01-01",
      to: "2026-01-01",
    })
    expect(before.currencies).toEqual([])
  })
})

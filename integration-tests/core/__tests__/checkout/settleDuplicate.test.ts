import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { seedSettle } from "./settleHelpers"

describeOnTargets("checkout duplicate payment", (getDb) => {
  const one = <T = unknown>(sql: string, ...args: unknown[]) =>
    getDb()
      .prepare(sql)
      .get(...args) as T

  it("a different second payment on a settled reservation is recorded with one event", async () => {
    const s = await seedSettle(getDb(), { a: 5, b: 0 })
    const r = await s.reserve()
    const first = await s.settle(s.paid(r.publicId, r.gross))
    const second = await s.settle(s.paid(r.publicId, r.gross, "pi_second"))

    expect(second).toEqual({ ...first, created: false })
    expect(s.rows("orders")).toBe(1)
    expect(s.rows("payments")).toBe(2)
    expect(s.rows("outbox WHERE event = 'payment.duplicate'")).toBe(1)
    expect(s.rows("order_events WHERE kind = 'payment.duplicate'")).toBe(1)
    expect(s.rows("audit_log WHERE action = 'payment:duplicate'")).toBe(1)
    expect(
      one(
        "SELECT payment_status, total_gross FROM orders WHERE public_id = ?",
        first.orderPublicId,
      ),
    ).toEqual({ payment_status: "paid", total_gross: r.gross })
    expect(
      one(
        "SELECT count(*) AS n FROM payments WHERE order_id = (SELECT id FROM orders WHERE public_id = ?)",
        first.orderPublicId,
      ),
    ).toEqual({ n: 2 })
    const last = one<{ provider_reference: string; amount: number }>(
      "SELECT provider_reference, amount FROM payments ORDER BY id DESC LIMIT 1",
    )
    expect(last).toEqual({ provider_reference: "pi_second", amount: r.gross })
    const payload = one<{ payload: string }>(
      "SELECT payload FROM outbox WHERE event = 'payment.duplicate'",
    )
    expect(JSON.parse(payload.payload)).toMatchObject({
      order: first.orderPublicId,
      amount: r.gross,
      currency: "USD",
    })
  })

  it("the same second payment delivered twice writes one extra row and one event", async () => {
    const s = await seedSettle(getDb(), { a: 5, b: 0 })
    const r = await s.reserve()
    await s.settle(s.paid(r.publicId, r.gross))
    await s.settle(s.paid(r.publicId, r.gross, "pi_second"))
    await s.settle(s.paid(r.publicId, r.gross, "pi_second"))

    expect(s.rows("payments")).toBe(2)
    expect(s.rows("order_events WHERE kind = 'payment.duplicate'")).toBe(1)
    expect(s.rows("outbox WHERE event = 'payment.duplicate'")).toBe(1)
    expect(s.rows("audit_log WHERE action = 'payment:duplicate'")).toBe(1)
  })

  it("the first payment's own reference stays a no-op", async () => {
    const s = await seedSettle(getDb(), { a: 5, b: 0 })
    const r = await s.reserve()
    await s.settle(s.paid(r.publicId, r.gross))
    await s.settle(s.paid(r.publicId, r.gross))

    expect(s.rows("payments")).toBe(1)
    expect(s.rows("order_events WHERE kind = 'payment.duplicate'")).toBe(0)
    expect(s.rows("outbox WHERE event = 'payment.duplicate'")).toBe(0)
    expect(s.rows("audit_log WHERE action = 'payment:duplicate'")).toBe(0)
  })

  it("a second payment with a different amount is still recorded", async () => {
    const s = await seedSettle(getDb(), { a: 5, b: 0 })
    const r = await s.reserve()
    const first = await s.settle(s.paid(r.publicId, r.gross))
    await s.settle(s.paid(r.publicId, r.gross - 100, "pi_second"))

    expect(s.rows("payments")).toBe(2)
    expect(
      one<{ amount: number }>("SELECT amount FROM payments WHERE provider_reference = 'pi_second'"),
    ).toEqual({ amount: r.gross - 100 })
    expect(
      one(
        "SELECT payment_status, total_gross FROM orders WHERE public_id = ?",
        first.orderPublicId,
      ),
    ).toEqual({ payment_status: "paid", total_gross: r.gross })
  })
})

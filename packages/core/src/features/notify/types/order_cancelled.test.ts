import { describe, expect, it } from "vitest"
import { renderTemplate } from "../template/engine"
import { buildOrderCancelledData, orderCancelledType } from "./order_cancelled"

describe("order_cancelled data", () => {
  it("marks a paid, partially refunded or refunded order for the refund note", () => {
    for (const paymentStatus of ["paid", "partially_refunded", "refunded"]) {
      expect(
        buildOrderCancelledData({ number: "ORD-1", customerName: "Ada", paymentStatus }).refunded,
      ).toBe(true)
    }
  })

  it("leaves an unpaid or authorized order without a refund note", () => {
    for (const paymentStatus of ["awaiting", "authorized"]) {
      expect(
        buildOrderCancelledData({ number: "ORD-1", customerName: "Ada", paymentStatus }).refunded,
      ).toBe(false)
    }
  })
})

describe("order_cancelled templates", () => {
  const charged = { number: "ORD-1", customerName: "Ada", refunded: true }
  const unpaid = { number: "ORD-1", customerName: "Ada", refunded: false }

  it("en differs between a charged and an unpaid order", () => {
    const template = orderCancelledType.defaultTemplates.en
    const paid = renderTemplate(template.text, charged, "text")
    const free = renderTemplate(template.text, unpaid, "text")
    expect(paid).toContain("a refund is on its way")
    expect(paid).not.toContain("not charged")
    expect(free).toContain("You were not charged")
    expect(free).not.toContain("refund")
  })

  it("tr differs between a charged and an unpaid order", () => {
    const template = orderCancelledType.defaultTemplates.tr
    const paid = renderTemplate(template.text, charged, "text")
    const free = renderTemplate(template.text, unpaid, "text")
    expect(paid).toContain("iade")
    expect(free).toContain("ödeme alınmadı")
    expect(free).not.toContain("iade")
  })
})

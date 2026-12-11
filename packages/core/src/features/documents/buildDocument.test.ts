import { describe, expect, it } from "vitest"
import type { OrderLineView, OrderView } from "../orders"
import { buildDocument } from "./buildDocument"

const line = (over: Partial<OrderLineView> = {}): OrderLineView => ({
  publicId: "orl_0000000001",
  name: "Pen",
  sku: "PEN-1",
  quantity: 2,
  returnableQuantity: 0,
  unitPriceNet: 500,
  unitPriceGross: 600,
  personalization: null,
  ...over,
})

const order = (over: Partial<OrderView> = {}): OrderView => ({
  publicId: "ord_0000000001",
  number: "2025-000001",
  state: "placed",
  paymentStatus: "paid",
  fulfillmentStatus: "unfulfilled",
  currency: "USD",
  subtotalNet: 1000,
  taxTotal: 200,
  totalGross: 1250,
  discountTotal: 0,
  shippingTotal: 50,
  stockException: false,
  hasPersonalization: false,
  placedAt: Date.UTC(2025, 0, 2),
  lang: "en",
  shippingAddress: null,
  lines: [line()],
  payments: [],
  fulfillments: [],
  ...over,
})

describe("buildDocument", () => {
  it("escapes injection in names, addresses and SKUs", () => {
    const malicious = order({
      number: "2025-000001",
      lines: [line({ name: "<script>alert(1)</script>", sku: '"><b>x' })],
      shippingAddress: { firstName: "<img src=x onerror=alert(1)>", city: "A & B" },
    })
    for (const kind of ["order_summary", "packing_slip", "delivery_note"] as const) {
      const { html } = buildDocument({ kind, order: malicious, channelName: "Shop" })
      expect(html).not.toContain("<script>")
      expect(html).not.toContain("<img")
      expect(html).not.toContain("<b>x")
      expect(html).toContain("&lt;script&gt;")
      expect(html).toContain("A &amp; B")
    }
  })

  it("escapes personalization fields as label: value", () => {
    const { html } = buildDocument({
      kind: "packing_slip",
      order: order({ lines: [line({ personalization: { Note: "<b>hi</b>" } })] }),
      channelName: "Shop",
    })
    expect(html).toContain("Note: &lt;b&gt;hi&lt;/b&gt;")
  })

  it("a packing slip prints no prices and is not titled a waybill", () => {
    const { html } = buildDocument({ kind: "packing_slip", order: order(), channelName: "Shop" })
    expect(html).not.toContain("$")
    expect(html).not.toContain("Unit price")
    expect(html).not.toMatch(/waybill|irsaliye/i)
    expect(html).toContain("Packing slip")
  })

  it("an order summary prints money and totals; a delivery note has a signature block", () => {
    const summary = buildDocument({ kind: "order_summary", order: order(), channelName: "Shop" })
    expect(summary.html).toContain("$12.50")
    expect(summary.html).toContain("Total")
    const note = buildDocument({ kind: "delivery_note", order: order(), channelName: "Shop" })
    expect(note.html).toContain("Delivery note")
    expect(note.html).toContain("Signature")
    expect(note.html).toContain("Delivery date")
  })

  it("uses the order language and falls back to English", async () => {
    const tr = buildDocument({
      kind: "order_summary",
      order: order({ lang: "tr" }),
      channelName: "Shop",
    })
    expect(tr.html).toContain("Sipariş özeti")
    const other = buildDocument({
      kind: "order_summary",
      order: order({ lang: "de" }),
      channelName: "Shop",
    })
    expect(other.html).toContain("Order summary")
  })

  it("closes every div it opens", () => {
    for (const kind of ["order_summary", "packing_slip", "delivery_note"] as const) {
      const { html } = buildDocument({ kind, order: order(), channelName: "Shop" })
      expect(html.match(/<div/g)?.length).toBe(html.match(/<\/div>/g)?.length)
    }
  })

  it("names the file from the kind and order number", () => {
    expect(
      buildDocument({ kind: "delivery_note", order: order(), channelName: "S" }).filename,
    ).toBe("delivery-note-2025-000001.html")
  })
})

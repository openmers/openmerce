import { describe, expect, it } from "vitest"
import { renderTemplate } from "../template/engine"
import { buildOrderDeliveredData, orderDeliveredType } from "./order_delivered"
import { buildOrderPlacedData, orderPlacedType } from "./order_placed"
import { buildOrderShippedData, orderShippedType } from "./order_shipped"
import { personalizationRows } from "./personalization"
import { buildReturnApprovedData, returnApprovedType } from "./return_approved"

const VALUES = { engraving: "<b>Ada</b>", gift: true, photo: "med_0123456789AB" }

/** Every order e-mail that lists lines must print the rows under its line. */
const ORDER_TYPES = [orderPlacedType, orderDeliveredType, orderShippedType, returnApprovedType]

const line = { name: "Pen", quantity: 1, personalization: VALUES }

const DATA = {
  order_placed: buildOrderPlacedData(
    {
      number: "ORD-1",
      customerName: "Ada",
      currency: "USD",
      subtotalNet: 1000,
      shippingTotal: 0,
      totalGross: 1000,
      lines: [{ ...line, unitPriceGross: 1000 }],
    },
    "en",
  ),
  order_delivered: buildOrderDeliveredData({ number: "ORD-1", customerName: "Ada", lines: [line] }),
  order_shipped: buildOrderShippedData({ number: "ORD-1", customerName: "Ada", lines: [line] }),
  return_approved: buildReturnApprovedData({ number: "ORD-1", customerName: "Ada", lines: [line] }),
}

describe("personalizationRows", () => {
  it("prints key/value rows with yes for a checked boolean", () => {
    expect(personalizationRows({ engraving: "Ada", gift: true, copies: 2 })).toEqual([
      { label: "engraving", value: "Ada" },
      { label: "gift", value: "yes" },
      { label: "copies", value: "2" },
    ])
  })

  it("hides an uploaded image's media id", () => {
    expect(personalizationRows({ photo: "med_0123456789AB" })).toEqual([
      { label: "photo", value: "image attached" },
    ])
  })

  it("returns no rows for null or an empty object", () => {
    expect(personalizationRows(null)).toEqual([])
    expect(personalizationRows(undefined)).toEqual([])
    expect(personalizationRows({})).toEqual([])
  })
})

describe("order e-mail personalization", () => {
  for (const definition of ORDER_TYPES) {
    it(`${definition.code}: prints escaped key/value rows under each line`, () => {
      const data = DATA[definition.code as keyof typeof DATA]
      const html = renderTemplate(definition.defaultTemplates.en.html, data, "html")
      expect(html).toContain("engraving: &lt;b&gt;Ada&lt;/b&gt;")
      expect(html).toContain("gift: yes")
      expect(html).toContain("photo: image attached")
      expect(html).not.toContain("<b>Ada</b>")
    })
  }
})

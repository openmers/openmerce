import { describe, expect, it } from "vitest"
import {
  formatOrderDate,
  MAX_CURSOR_LENGTH,
  toOrderDetailModel,
  toOrderListModel,
  toReturnListModel,
  toReturnSettingsModel,
  validCursor,
} from "./accountOrders"
import {
  parseReturnForm,
  returnableLines,
  returnErrorCode,
  returnErrorMessage,
  returnStatusMessage,
} from "./returnForm"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

const PLACED_AT = 1704164640000

function orderView() {
  return {
    id: "ord_1",
    number: "1001",
    state: "fulfilled",
    paymentStatus: "paid",
    fulfillmentStatus: "delivered",
    currency: "USD",
    totalGross: 5000,
    hasPersonalization: false,
    placedAt: PLACED_AT,
    subtotalNet: 4000,
    taxTotal: 500,
    discountTotal: 100,
    shippingTotal: 600,
    stockException: false,
    lines: [
      {
        id: "oln_1",
        name: "Tea",
        sku: "T-1",
        quantity: 2,
        returnableQuantity: 1,
        unitPriceNet: 2000,
        unitPriceGross: 2500,
        personalization: null,
        images: {},
      },
    ],
    payments: [{ id: "pay_1", amount: 5000, currency: "USD", state: "captured", refunded: 0 }],
    fulfillments: [
      {
        state: "delivered",
        carrier: "DHL",
        trackingNumber: "TRK1",
        deliveredAt: PLACED_AT,
      },
    ],
  }
}

describe("cursor paging", () => {
  it("keeps a cursor within the contract limit and rejects an oversized one", () => {
    expect(validCursor("abc")).toBe("abc")
    expect(validCursor("  ")).toBeUndefined()
    expect(validCursor(null)).toBeUndefined()
    expect(validCursor("x".repeat(MAX_CURSOR_LENGTH + 1))).toBeUndefined()
  })

  it("builds a next-page path with the cursor encoded as a query value", () => {
    const model = toOrderListModel(
      {
        items: [
          {
            id: "ord_1",
            number: "1001",
            state: "paid",
            paymentStatus: "paid",
            fulfillmentStatus: "unfulfilled",
            currency: "USD",
            totalGross: 1200,
            hasPersonalization: false,
            stockException: false,
            placedAt: PLACED_AT,
          },
        ],
        nextCursor: "a+b/c=",
      },
      "tr",
      "en",
    )
    expect(model.rows[0]?.href).toBe("/tr/account/orders/ord_1")
    expect(model.rows[0]?.totalText).toContain("12")
    expect(model.nextPath).toBe("/tr/account/orders?cursor=a%2Bb%2Fc%3D")
  })

  it("omits the next link when the cursor is missing or too long", () => {
    const item = {
      id: "ord_1",
      number: "1",
      state: "paid",
      paymentStatus: "paid",
      fulfillmentStatus: "unfulfilled",
      currency: "USD",
      totalGross: 0,
      hasPersonalization: false,
      stockException: false,
      placedAt: PLACED_AT,
    }
    expect(toOrderListModel({ items: [item], nextCursor: null }, "en", "en").nextPath).toBeNull()
    const long = toOrderListModel(
      { items: [item], nextCursor: "x".repeat(MAX_CURSOR_LENGTH + 1) },
      "en",
      "en",
    )
    expect(long.nextPath).toBeNull()
  })
})

describe("detail model", () => {
  it("formats dates in UTC and every money value in the order currency", () => {
    const model = toOrderDetailModel(orderView(), "en", "en")
    expect(model.dateText).toMatch(/2024/)
    expect(formatOrderDate(PLACED_AT, "xx")).toMatch(/2024/)
    expect(model.lines[0]?.totalText).toContain("50")
    expect(model.lines[0]?.returnableQuantity).toBe(1)
    expect(model.totals.totalText).toContain("50")
    expect(model.payments[0]?.amountText).toContain("50")
    expect(model.fulfillments[0]?.carrier).toBe("DHL")
    expect(model.fulfillments[0]?.trackingNumber).toBe("TRK1")
    expect(model.documentPath).toBe("/account/orders/ord_1/document")
  })

  it("offers only lines that still have returnable units", () => {
    const model = toOrderDetailModel(orderView(), "en", "en")
    const line = model.lines[0]
    expect(line).toBeDefined()
    if (!line) return
    expect(returnableLines([line]).map((item) => item.id)).toEqual(["oln_1"])
    expect(returnableLines([{ ...line, returnableQuantity: 0 }])).toEqual([])
  })
})

describe("return form parsing", () => {
  const lines = [
    { id: "oln_1", quantity: 2 },
    { id: "oln_2", quantity: 1 },
  ]

  it("accepts whole quantities above zero and ignores zero lines", () => {
    const result = parseReturnForm(
      form({ kind: "withdrawal", "quantity-oln_1": "1", "quantity-oln_2": "0", reason: "late" }),
      lines,
    )
    expect(result).toEqual({
      ok: true,
      lines: [{ orderLineId: "oln_1", quantity: 1 }],
      kind: "withdrawal",
      reason: "late",
    })
  })

  it("rejects no selected lines, an empty order and a bad quantity", () => {
    expect(parseReturnForm(form({ kind: "other" }), lines)).toEqual({
      ok: false,
      error: "no_items",
    })
    expect(parseReturnForm(form({ kind: "other", "quantity-oln_1": "0" }), lines)).toEqual({
      ok: false,
      error: "no_items",
    })
    expect(parseReturnForm(form({ kind: "other", "quantity-oln_1": "1" }), [])).toEqual({
      ok: false,
      error: "no_items",
    })
    for (const bad of ["-1", "1.5", "abc"]) {
      expect(parseReturnForm(form({ kind: "other", "quantity-oln_1": bad }), lines)).toEqual({
        ok: false,
        error: "invalid_quantity",
      })
    }
  })

  it("rejects a quantity above the ordered amount, a bad kind and a long reason", () => {
    expect(parseReturnForm(form({ kind: "other", "quantity-oln_1": "3" }), lines)).toEqual({
      ok: false,
      error: "quantity_too_large",
    })
    expect(parseReturnForm(form({ kind: "x", "quantity-oln_1": "1" }), lines)).toEqual({
      ok: false,
      error: "invalid_kind",
    })
    expect(
      parseReturnForm(
        form({ kind: "other", "quantity-oln_1": "1", reason: "x".repeat(501) }),
        lines,
      ),
    ).toEqual({ ok: false, error: "reason_too_long" })
  })
})

describe("return presentation and error mapping", () => {
  it("maps return settings and summaries", () => {
    expect(
      toReturnSettingsModel({ maxDays: 14, description: "Send it back", customerCanRequest: true }),
    ).toEqual({ canRequest: true, description: "Send it back", maxDays: 14 })
    const row = {
      id: "ret_1",
      orderId: "ord_1",
      state: "requested",
      kind: "other",
      createdAt: PLACED_AT,
      noticeAt: null,
      rejectionReason: "stale",
    } as const
    const rows = toReturnListModel(
      [row, { ...row, id: "ret_2", state: "rejected", rejectionReason: "Item was used" }],
      "en",
    )
    expect(rows[0]?.state).toBe("requested")
    expect(rows[0]?.rejectionReason).toBeNull()
    expect(rows[1]?.rejectionReason).toBe("Item was used")
  })

  it("maps known API codes and falls back for unknown ones", () => {
    expect(returnErrorCode("WINDOW_CLOSED")).toBe("window_closed")
    expect(returnErrorCode("CUSTOMER_RETURNS_DISABLED")).toBe("returns_disabled")
    expect(returnErrorCode("INVALID_INPUT")).toBe("invalid_return")
    expect(returnErrorCode("CONFLICT")).toBe("invalid_return")
    expect(returnErrorCode("NOT_FOUND")).toBe("invalid_return")
    expect(returnErrorCode("SOMETHING")).toBe("request_failed")
    expect(returnErrorMessage("window_closed")).toMatch(/window/)
    expect(returnErrorMessage("unknown")).toMatch(/went wrong/)
    expect(returnErrorMessage(null)).toBeNull()
    expect(returnStatusMessage("return_requested")).toMatch(/received/)
    expect(returnStatusMessage("other")).toBeNull()
  })
})

import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { printHtml } from "../../lib/printHtml"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

vi.mock("../../lib/printHtml", () => ({ printHtml: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(printHtml).mockClear()
})

const order = {
  id: "ord_1",
  number: "1001",
  state: "placed",
  paymentStatus: "captured",
  fulfillmentStatus: "unfulfilled",
  currency: "USD",
  totalGross: 12_550,
  hasPersonalization: false,
  placedAt: 1_700_000_000_000,
  subtotalNet: 10_000,
  taxTotal: 2_050,
  discountTotal: 500,
  shippingTotal: 1_000,
  stockException: false,
  lines: [],
  payments: [],
  fulfillments: [],
}

describe("DocumentsSection", () => {
  it("prints each document kind through the API", async () => {
    const api = mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order }),
      "admin.documents.get": () => ({
        html: "<!doctype html><title>doc</title>",
        filename: "doc.html",
        version: 1,
      }),
    })
    renderApp("/orders/ord_1?embedded=1")

    for (const [label, kind] of [
      ["Order summary", "order_summary"],
      ["Packing slip", "packing_slip"],
      ["Delivery note", "delivery_note"],
    ] as const) {
      await userEvent.click(await screen.findByRole("button", { name: label }))
      await waitFor(() =>
        expect(api.callsTo("admin.documents.get").at(-1)?.input).toEqual({
          orderId: "ord_1",
          kind,
        }),
      )
    }
    expect(printHtml).toHaveBeenCalledTimes(3)
  })
})

import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const order = {
  id: "ord_1",
  number: "1001",
  state: "placed",
  paymentStatus: "paid",
  fulfillmentStatus: "unfulfilled",
  currency: "USD",
  totalGross: 12_000,
  hasPersonalization: false,
  placedAt: 1_700_000_000_000,
  subtotalNet: 10_000,
  taxTotal: 2_000,
  discountTotal: 0,
  shippingTotal: 0,
  stockException: false,
  lines: [
    {
      id: "line_1",
      name: "Sneaker",
      sku: "SNK-1",
      quantity: 2,
      unitPriceNet: 5_000,
      unitPriceGross: 6_000,
      personalization: null,
    },
  ],
  payments: [],
  fulfillments: [],
}

const shipment = {
  id: "ful_1",
  state: "pending",
  kind: "physical",
  carrier: "DHL",
  trackingNumber: "T-1",
  trackingUrlTemplate: null,
  deliveredAt: null,
  createdAt: 1_700_000_000_000,
  lines: [{ orderLineId: "line_1", quantity: 1 }],
}

function handlers(create?: () => unknown) {
  return {
    "admin.me": me(["orders:read", "orders:write"]),
    "admin.orders.get": () => ({ order }),
    "admin.fulfillments.list": () => ({ items: [shipment] }),
    "admin.fulfillments.create": create ?? (() => ({ id: "ful_2" })),
  }
}

describe("FulfillmentPanel", () => {
  it("lists shipments and marks one shipped", async () => {
    const api = mockApi({
      ...handlers(),
      "admin.fulfillments.markShipped": () => ({ ok: true }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Shipments" })).toBeInTheDocument()
    expect(screen.getByText("DHL")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Mark shipped" }))
    await waitFor(() => expect(api.callsTo("admin.fulfillments.markShipped")).toHaveLength(1))
  })

  it("creates a shipment from selected lines", async () => {
    const api = mockApi(handlers())
    renderApp("/orders/ord_1?embedded=1")

    await userEvent.click(await screen.findByRole("button", { name: "Create shipment" }))
    await userEvent.type(screen.getByLabelText("Qty"), "1")
    await userEvent.click(screen.getByRole("button", { name: "Create" }))
    await waitFor(() => expect(api.callsTo("admin.fulfillments.create")).toHaveLength(1))
    expect(api.callsTo("admin.fulfillments.create")[0]?.input).toMatchObject({
      orderId: "ord_1",
      lines: [{ orderLineId: "line_1", quantity: 1 }],
    })
  })
})

import { screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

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
  lines: [
    {
      id: "line_1",
      name: "Sneaker",
      sku: "SNK-1",
      quantity: 2,
      unitPriceNet: 5_000,
      unitPriceGross: 6_025,
      personalization: null,
      images: {},
    },
  ],
  payments: [],
}

describe("OrderDetail", () => {
  it("renders lines and totals for the requested order", async () => {
    const api = mockApi({ "admin.me": me(["orders:read"]), "admin.orders.get": () => ({ order }) })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Sneaker" })).toBeInTheDocument()
    expect(screen.getByText("$100.00")).toBeInTheDocument()
    expect(screen.getByText("-$5.00")).toBeInTheDocument()
    expect(screen.getByText("$10.00")).toBeInTheDocument()
    expect(screen.getByText("$20.50")).toBeInTheDocument()
    expect(screen.getByText("$125.50")).toBeInTheDocument()
    expect(api.callsTo("admin.orders.get")[0]?.input).toEqual({ id: "ord_1" })
  })

  it("shows the personalization values of a line", async () => {
    const lines = [
      {
        ...order.lines[0],
        personalization: { engraving: "Ada", gift: true, photo: "med_1" },
        images: { photo: "https://media.test/signed" },
      },
    ]
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order: { ...order, lines } }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText("engraving: Ada")).toBeInTheDocument()
    expect(screen.getByText("gift: yes")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "Sneaker photo" })).toHaveAttribute(
      "src",
      "https://media.test/signed",
    )
  })

  it("warns when stock could not be reserved", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order: { ...order, stockException: true } }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText(/Stock was not reserved for this order/i)).toBeInTheDocument()
  })

  it("renders a guest order with no address, no SKU, no notes and an untracked shipment", async () => {
    const guest = {
      ...order,
      shippingAddress: null,
      lines: [{ ...order.lines[0], sku: null, personalization: null }],
      fulfillments: [],
    }
    const shipment = {
      id: "ful_1",
      state: "pending",
      kind: "physical",
      carrier: null,
      trackingNumber: null,
      trackingUrlTemplate: null,
      deliveredAt: null,
      createdAt: 1_700_000_000_000,
      lines: [{ orderLineId: "line_1", quantity: 1 }],
    }
    mockApi({
      "admin.me": me(["orders:read", "orders:write"]),
      "admin.orders.get": () => ({ order: guest }),
      "admin.orders.notes.list": () => ({ items: [] }),
      "admin.fulfillments.list": () => ({ items: [shipment] }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Sneaker" })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole("cell", { name: "-" })).toHaveLength(3))
  })
})

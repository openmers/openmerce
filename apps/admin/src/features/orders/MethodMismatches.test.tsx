import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const order = {
  id: "ord_1",
  number: "1001",
  state: "placed",
  paymentStatus: "captured",
  fulfillmentStatus: "unfulfilled",
  currency: "USD",
  totalGross: 1_000,
  hasPersonalization: false,
  placedAt: 1_700_000_000_000,
  subtotalNet: 1_000,
  taxTotal: 0,
  discountTotal: 0,
  shippingTotal: 0,
  stockException: false,
  lines: [],
  payments: [],
  fulfillments: [],
}

const mismatch = {
  reservation: "rsv_1",
  event: "capture",
  method: "card",
  reservationMethod: "bank",
  reference: "pi_9",
  amount: 1_000,
  currency: "USD",
  at: 1_700_000_000_000,
}

const heading = "Payment events from another payment method were refused"

describe("MethodMismatches", () => {
  it("warns on the order page about a refused event", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order, paymentWarnings: [mismatch] }),
      "admin.orders.steps": () => ({ items: [] }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText(heading)).toBeInTheDocument()
    expect(screen.getByText(/capture from card \(checkout used bank\)/)).toBeInTheDocument()
    expect(screen.getByText(/ref pi_9/)).toBeInTheDocument()
  })

  it("shows no warning for an order without mismatches", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order, paymentWarnings: [] }),
      "admin.orders.steps": () => ({ items: [] }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.queryByText(heading)).not.toBeInTheDocument()
  })

  it("lists refused events without an order on the orders page", async () => {
    const api = mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.list": () => ({ items: [], nextCursor: null }),
      "admin.payments.pendingTransfers": () => ({ items: [] }),
      "admin.payments.methodMismatches": () => ({ items: [mismatch] }),
    })
    renderApp("/orders?embedded=1")

    expect(await screen.findByText(heading)).toBeInTheDocument()
    expect(screen.getByText(/rsv_1/)).toBeInTheDocument()
    expect(api.callsTo("admin.payments.methodMismatches")).toHaveLength(1)
  })

  it("warns when refused events cannot be loaded instead of showing nothing", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.list": () => ({ items: [], nextCursor: null }),
      "admin.payments.pendingTransfers": () => ({ items: [] }),
      "admin.payments.methodMismatches": () => {
        throw new ApiFail("FORBIDDEN", 403, "Forbidden")
      },
    })
    renderApp("/orders?embedded=1")

    expect(
      await screen.findByText(
        /Refused payment events could not be loaded: You do not have permission/,
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(heading)).not.toBeInTheDocument()
  })
})

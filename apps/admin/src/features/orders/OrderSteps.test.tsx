import { screen } from "@testing-library/react"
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
  lines: [],
  payments: [],
  fulfillments: [],
}

type Step = {
  id: string
  kind: string
  topic: string
  status: string
  attempts: number
  lastError: string | null
  nextAttemptAt: number
  createdAt: number
  updatedAt: number
}

const steps: Step[] = [
  {
    id: "evt_1",
    kind: "invoice",
    topic: "order.placed",
    status: "pending",
    attempts: 0,
    lastError: null,
    nextAttemptAt: 1_700_000_000_000,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
  },
  {
    id: "evt_2",
    kind: "invoice",
    topic: "invoice.issue",
    status: "failed",
    attempts: 3,
    lastError: "provider offline",
    nextAttemptAt: 1_700_000_060_000,
    createdAt: 1_700_000_010_000,
    updatedAt: 1_700_000_020_000,
  },
  {
    id: "evt_3",
    kind: "webhook",
    topic: "custom.topic",
    status: "dead",
    attempts: 5,
    lastError: null,
    nextAttemptAt: 1_700_000_060_000,
    createdAt: 1_700_000_030_000,
    updatedAt: 1_700_000_040_000,
  },
]

describe("OrderSteps", () => {
  it("renders the outbox steps of the order", async () => {
    const api = mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order }),
      "admin.orders.steps": () => ({ items: steps }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Steps" })).toBeInTheDocument()
    expect(screen.getByText("Order placed")).toBeInTheDocument()
    expect(screen.getByText("Issue invoice")).toBeInTheDocument()
    expect(screen.getByText("custom.topic")).toBeInTheDocument()
    expect(screen.getByText("provider offline")).toBeInTheDocument()
    expect(screen.getByText("Pending")).toBeInTheDocument()
    expect(screen.getByText("Failed")).toBeInTheDocument()
    expect(screen.getByText("Dead")).toBeInTheDocument()
    expect(screen.getByText("3")).toBeInTheDocument()
    expect(api.callsTo("admin.orders.steps")[0]?.input).toEqual({ id: "ord_1" })
  })

  it("shows an empty state when the order has no steps", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order }),
      "admin.orders.steps": () => ({ items: [] }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText("No outbox steps for this order yet.")).toBeInTheDocument()
  })
})

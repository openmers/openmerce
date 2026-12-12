import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const authorized = {
  id: "pay_1",
  amount: 5_000,
  currency: "USD",
  state: "authorized",
  refunded: 0,
}

const order = {
  id: "ord_1",
  number: "1001",
  state: "placed",
  paymentStatus: "authorized",
  fulfillmentStatus: "unfulfilled",
  currency: "USD",
  totalGross: 5_000,
  hasPersonalization: false,
  placedAt: 1_700_000_000_000,
  subtotalNet: 5_000,
  taxTotal: 0,
  discountTotal: 0,
  shippingTotal: 0,
  stockException: false,
  lines: [],
  payments: [authorized],
  fulfillments: [],
}

function handlers(overrides: Record<string, unknown> = {}) {
  return {
    "admin.me": me(["orders:read", "orders:write"]),
    "admin.orders.get": () => ({ order: { ...order, ...overrides } }),
  }
}

describe("OrderActions", () => {
  it("hides the actions without orders:write", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Complete order" })).toBeNull()
    expect(screen.queryByRole("button", { name: /^Capture/ })).toBeNull()
  })

  it("hides cancel and complete when the order is no longer open", async () => {
    mockApi(handlers({ state: "cancelled", payments: [] }))
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Complete order" })).toBeNull()
  })

  it("completes a placed order after confirming", async () => {
    const api = mockApi({
      ...handlers(),
      "admin.orders.transition": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Complete order" }))
    const dialog = within(await screen.findByRole("dialog"))
    expect(dialog.getByText(/cannot be undone/i)).toBeInTheDocument()
    await user.click(dialog.getByRole("button", { name: "Complete order" }))

    await waitFor(() => expect(api.callsTo("admin.orders.transition")).toHaveLength(1))
    expect(api.callsTo("admin.orders.transition")[0]?.input).toEqual({
      id: "ord_1",
      to: "completed",
    })
  })

  it("shows the server message when completion is refused", async () => {
    mockApi({
      ...handlers(),
      "admin.orders.transition": () => {
        throw new ApiFail("CONFLICT", 409, "order cannot be completed: it is not fully paid")
      },
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Complete order" }))
    const dialog = within(await screen.findByRole("dialog"))
    await user.click(dialog.getByRole("button", { name: "Complete order" }))

    expect(
      await dialog.findByText("order cannot be completed: it is not fully paid"),
    ).toBeInTheDocument()
  })

  it("cancels with an optional reason", async () => {
    const api = mockApi({
      ...handlers(),
      "admin.orders.cancel": () => ({ ok: true, refunds: [], failedRefunds: [] }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Cancel order" }))
    const dialog = within(await screen.findByRole("dialog"))
    expect(dialog.getByText(/releases the reserved stock and refunds/i)).toBeInTheDocument()
    await user.type(dialog.getByRole("textbox", { name: "Cancellation reason" }), "Customer asked")
    await user.click(dialog.getByRole("button", { name: "Cancel order" }))

    await waitFor(() => expect(api.callsTo("admin.orders.cancel")).toHaveLength(1))
    expect(api.callsTo("admin.orders.cancel")[0]?.input).toEqual({
      id: "ord_1",
      reason: "Customer asked",
    })
  })

  it("warns when refunds failed, also after the order turns cancelled", async () => {
    let cancelled = false
    mockApi({
      ...handlers(),
      "admin.orders.get": () => ({
        order: { ...order, ...(cancelled ? { state: "cancelled", payments: [] } : {}) },
      }),
      "admin.orders.cancel": () => {
        cancelled = true
        return {
          ok: true,
          refunds: [],
          failedRefunds: [
            { paymentId: "pay_1", error: "locked" },
            { paymentId: "pay_2", error: "locked" },
          ],
        }
      },
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Cancel order" }))
    const dialog = within(await screen.findByRole("dialog"))
    await user.click(dialog.getByRole("button", { name: "Cancel order" }))

    expect(
      await screen.findByText("Order cancelled, but 2 refunds failed: refund manually."),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull())
    expect(
      screen.getByText("Order cancelled, but 2 refunds failed: refund manually."),
    ).toBeInTheDocument()
  })

  it("captures an authorized payment", async () => {
    const api = mockApi({
      ...handlers(),
      "admin.payments.capture": () => ({ ok: true, state: "settled" }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Capture $50.00" }))
    const dialog = within(await screen.findByRole("dialog"))
    expect(dialog.getByText(/\$50\.00/)).toBeInTheDocument()
    await user.click(dialog.getByRole("button", { name: "Capture payment" }))

    await waitFor(() => expect(api.callsTo("admin.payments.capture")).toHaveLength(1))
    expect(api.callsTo("admin.payments.capture")[0]?.input).toEqual({ id: "pay_1" })
  })
})

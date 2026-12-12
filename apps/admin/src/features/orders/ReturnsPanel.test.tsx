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

const summary = {
  id: "ret_1",
  orderId: "ord_1",
  state: "requested",
  kind: "withdrawal",
  createdAt: 1_700_000_000_000,
  noticeAt: null,
  rejectionReason: null,
}

const view = {
  ...summary,
  reason: "Too small",
  noticeChannel: "form",
  returnCode: "R-1",
  shipmentStatus: "shipped",
  shipmentCarrier: "UPS",
  trackingNumber: "TRK-1",
  lines: [{ orderLineId: "line_1", quantity: 1, restockable: true }],
}

function handlers(state: string, permissions = ["orders:read", "orders:write"]) {
  return {
    "admin.me": me(permissions),
    "admin.orders.get": () => ({ order }),
    "admin.fulfillments.list": () => ({ items: [] }),
    "admin.returns.list": () => ({ items: [{ ...summary, state }], nextCursor: null }),
    "admin.returns.get": () => ({ return: { ...view, state }, manualRefund: null }),
  }
}

describe("ReturnsPanel", () => {
  it("lists a return with the line name and approves it", async () => {
    const api = mockApi({
      ...handlers("requested"),
      "admin.returns.approve": () => ({ ok: true }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Returns" })).toBeInTheDocument()
    expect(await screen.findByText("Sneaker × 1")).toBeInTheDocument()
    expect(screen.getByText("Withdrawal")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(api.callsTo("admin.returns.approve")).toHaveLength(1))
    expect(api.callsTo("admin.returns.approve")[0]?.input).toMatchObject({ id: "ret_1" })
  })

  it("receives an approved return with the restock choice", async () => {
    const api = mockApi({
      ...handlers("approved"),
      "admin.returns.receive": () => ({ ok: true }),
    })
    renderApp("/orders/ord_1?embedded=1")

    const checkbox = await screen.findByRole("checkbox", { name: "Restock Sneaker" })
    await userEvent.click(checkbox)
    await userEvent.click(screen.getByRole("button", { name: "Receive" }))
    await waitFor(() => expect(api.callsTo("admin.returns.receive")).toHaveLength(1))
    expect(api.callsTo("admin.returns.receive")[0]?.input).toMatchObject({
      id: "ret_1",
      restock: [{ orderLineId: "line_1", restockable: false }],
    })
  })

  it("rejects an approved return", async () => {
    const api = mockApi({
      ...handlers("approved"),
      "admin.returns.reject": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.type(await screen.findByLabelText("Rejection reason"), "  Item was used  ")
    await user.click(screen.getByRole("button", { name: "Reject" }))
    await waitFor(() => expect(api.callsTo("admin.returns.reject")).toHaveLength(1))
    expect(api.callsTo("admin.returns.reject")[0]?.input).toEqual({
      id: "ret_1",
      reason: "Item was used",
    })
  })

  it("shows the rejection reason on a rejected return", async () => {
    mockApi({
      ...handlers("rejected"),
      "admin.returns.get": () => ({
        return: { ...view, state: "rejected", rejectionReason: "Item was used" },
        manualRefund: null,
      }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText("Rejection reason: Item was used")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument()
  })

  it("starts a return with the picked line and options", async () => {
    const api = mockApi({
      ...handlers("approved"),
      "admin.returns.create": () => ({ id: "ret_2" }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Start return" }))
    await user.click(await screen.findByRole("checkbox", { name: "Return Sneaker" }))
    const reason = await screen.findByLabelText("Reason")
    await user.type(reason, "Does not fit")
    await user.click(screen.getByRole("switch", { name: "Restock Sneaker" }))
    await user.click(screen.getByRole("checkbox", { name: "Approve immediately" }))
    await user.click(screen.getByRole("button", { name: "Create return" }))

    await waitFor(() => expect(api.callsTo("admin.returns.create")).toHaveLength(1))
    expect(api.callsTo("admin.returns.create")[0]?.input).toMatchObject({
      orderId: "ord_1",
      lines: [{ orderLineId: "line_1", quantity: 1, restockable: false }],
      kind: "withdrawal",
      reason: "Does not fit",
      autoApprove: true,
    })
  })

  it("saves the return shipment details", async () => {
    const api = mockApi({
      ...handlers("approved"),
      "admin.returns.setShipment": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    const carrier = await screen.findByLabelText("Carrier")
    await user.clear(carrier)
    await user.type(carrier, "DHL")
    await user.click(screen.getByRole("button", { name: "Save shipment" }))

    await waitFor(() => expect(api.callsTo("admin.returns.setShipment")).toHaveLength(1))
    expect(api.callsTo("admin.returns.setShipment")[0]?.input).toMatchObject({
      id: "ret_1",
      returnCode: "R-1",
      carrier: "DHL",
      trackingNumber: "TRK-1",
      status: "shipped",
    })
  })

  it("shows no actions without the write permission", async () => {
    mockApi(handlers("approved", ["orders:read"]))
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Returns" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Receive" })).not.toBeInTheDocument()
    expect(screen.queryByRole("checkbox", { name: "Restock Sneaker" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Start return" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Save shipment" })).not.toBeInTheDocument()
  })

  it("warns about a manual refund and records it with the return key", async () => {
    const api = mockApi({
      ...handlers("received"),
      "admin.returns.get": () => ({
        return: { ...view, state: "received" },
        manualRefund: { paymentId: "pay_1", amount: 2400 },
      }),
      "admin.payments.refund": () => ({ refund: "ref_1", state: "settled" }),
    })
    const user = userEvent.setup()
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText(/cannot refund automatically/i)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Record refund" }))
    const buttons = await screen.findAllByRole("button", { name: "Record refund" })
    await user.click(buttons[buttons.length - 1] as HTMLElement)

    await waitFor(() => expect(api.callsTo("admin.payments.refund")).toHaveLength(1))
    expect(api.callsTo("admin.payments.refund")[0]?.input).toMatchObject({
      id: "pay_1",
      amount: 2400,
      idempotencyKey: "return:ret_1:pay_1",
      reason: "return received",
    })
  })

  it("hides the manual refund button without the write permission", async () => {
    mockApi({
      ...handlers("received", ["orders:read"]),
      "admin.returns.get": () => ({
        return: { ...view, state: "received" },
        manualRefund: { paymentId: "pay_1", amount: 2400 },
      }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText(/cannot refund automatically/i)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Record refund" })).not.toBeInTheDocument()
  })
})

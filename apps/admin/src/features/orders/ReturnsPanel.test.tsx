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
}

const view = {
  ...summary,
  reason: "Too small",
  noticeChannel: "form",
  returnCode: "R-1",
  lines: [{ orderLineId: "line_1", quantity: 1, restockable: true }],
}

function handlers(state: string, permissions = ["orders:read", "orders:write"]) {
  return {
    "admin.me": me(permissions),
    "admin.orders.get": () => ({ order }),
    "admin.fulfillments.list": () => ({ items: [] }),
    "admin.returns.list": () => ({ items: [{ ...summary, state }], nextCursor: null }),
    "admin.returns.get": () => ({ return: { ...view, state } }),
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

  it("shows no actions without the write permission", async () => {
    mockApi(handlers("approved", ["orders:read"]))
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Returns" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Receive" })).not.toBeInTheDocument()
    expect(screen.queryByRole("checkbox", { name: "Restock Sneaker" })).not.toBeInTheDocument()
  })
})

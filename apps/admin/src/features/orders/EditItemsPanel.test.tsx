import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const order = {
  id: "ord_1",
  number: "1001",
  state: "placed",
  paymentStatus: "authorized",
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

function preview(overrides: Record<string, unknown> = {}) {
  return {
    currency: "USD",
    state: "placed",
    version: 3,
    lines: [
      {
        lineId: "line_1",
        variantId: "var_1",
        name: "Sneaker",
        sku: "SNK-1",
        change: "increased",
        before: { quantity: 2, unitPriceNet: 5_000, unitPriceGross: 6_000 },
        after: { quantity: 4, unitPriceNet: 5_000, unitPriceGross: 6_000 },
        beforeAmount: { net: 10_000, tax: 2_000, gross: 12_000 },
        afterAmount: { net: 20_000, tax: 4_000, gross: 24_000 },
      },
    ],
    totals: {
      before: { net: 10_000, tax: 2_000, gross: 12_000 },
      after: { net: 20_000, tax: 4_000, gross: 24_000 },
    },
    stockDelta: [{ variantId: "var_1", units: 2 }],
    blockers: [],
    ...overrides,
  }
}

function handlers(overrides: Record<string, unknown> = {}) {
  return {
    "admin.me": me(["orders:read", "orders:write"]),
    "admin.orders.get": () => ({ order: { ...order, ...overrides } }),
  }
}

async function openPanel() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "Edit items" }))
  return { user, dialog: within(await screen.findByRole("dialog")) }
}

describe("EditItemsPanel", () => {
  it("stays hidden without orders:write or outside the placed state", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.get": () => ({ order }),
    })
    renderApp("/orders/ord_1?embedded=1")
    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Edit items" })).toBeNull()
  })

  it("hides the panel when the order is no longer placed", async () => {
    mockApi(handlers({ state: "cancelled" }))
    renderApp("/orders/ord_1?embedded=1")
    expect(await screen.findByRole("heading", { name: "Order 1001" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Edit items" })).toBeNull()
  })

  it("previews line diffs and totals, and blocks apply on blockers", async () => {
    const api = mockApi({
      ...handlers(),
      "admin.orders.amendPreview": () => preview({ blockers: [{ code: "LINE_SHIPPED" }] }),
    })
    renderApp("/orders/ord_1?embedded=1")
    const { user, dialog } = await openPanel()

    fireEvent.change(dialog.getByRole("spinbutton", { name: "Quantity for Sneaker" }), {
      target: { value: "4" },
    })
    await user.click(dialog.getByRole("button", { name: "Preview" }))

    expect(await dialog.findByText("Sneaker: 2 → 4")).toBeInTheDocument()
    expect(dialog.getByText("$120.00")).toBeInTheDocument()
    expect(dialog.getByText("$240.00")).toBeInTheDocument()
    expect(await dialog.findByText("A shipped line cannot be changed.")).toBeInTheDocument()
    expect(dialog.getByRole("button", { name: "Apply" })).toBeDisabled()
    expect(api.callsTo("admin.orders.amendPreview")[0]?.input).toEqual({
      id: "ord_1",
      edits: [{ kind: "quantity", lineId: "line_1", quantity: 4 }],
    })
  })

  it("invalidates a preview when an input changes, then applies the fresh one", async () => {
    const api = mockApi({
      ...handlers(),
      "admin.orders.amendPreview": () => preview(),
      "admin.orders.amend": () => ({ applied: true, version: 4, preview: preview() }),
    })
    renderApp("/orders/ord_1?embedded=1")
    const { user, dialog } = await openPanel()
    const quantity = dialog.getByRole("spinbutton", { name: "Quantity for Sneaker" })

    fireEvent.change(quantity, { target: { value: "4" } })
    await user.click(dialog.getByRole("button", { name: "Preview" }))
    await waitFor(() => expect(dialog.getByRole("button", { name: "Apply" })).toBeEnabled())

    fireEvent.change(quantity, { target: { value: "5" } })
    expect(dialog.getByRole("button", { name: "Apply" })).toBeDisabled()
    expect(dialog.getByText(/preview again before applying/i)).toBeInTheDocument()

    await user.click(dialog.getByRole("button", { name: "Preview" }))
    await waitFor(() => expect(dialog.getByRole("button", { name: "Apply" })).toBeEnabled())
    await user.click(dialog.getByRole("button", { name: "Apply" }))

    await waitFor(() => expect(api.callsTo("admin.orders.amend")).toHaveLength(1))
    expect(api.callsTo("admin.orders.amend")[0]?.input).toEqual({
      id: "ord_1",
      edits: [{ kind: "quantity", lineId: "line_1", quantity: 5 }],
      expectedVersion: 3,
    })
    await waitFor(() => expect(api.callsTo("admin.orders.get").length).toBeGreaterThan(1))
  })

  it("shows the server's conflict message verbatim", async () => {
    mockApi({
      ...handlers(),
      "admin.orders.amendPreview": () => preview(),
      "admin.orders.amend": () => {
        throw new ApiFail("CONFLICT", 409, "amendment blocked: BELOW_SHIPPED")
      },
    })
    renderApp("/orders/ord_1?embedded=1")
    const { user, dialog } = await openPanel()

    fireEvent.change(dialog.getByRole("spinbutton", { name: "Quantity for Sneaker" }), {
      target: { value: "4" },
    })
    await user.click(dialog.getByRole("button", { name: "Preview" }))
    await waitFor(() => expect(dialog.getByRole("button", { name: "Apply" })).toBeEnabled())
    await user.click(dialog.getByRole("button", { name: "Apply" }))

    expect(await dialog.findByText("amendment blocked: BELOW_SHIPPED")).toBeInTheDocument()
  })
})

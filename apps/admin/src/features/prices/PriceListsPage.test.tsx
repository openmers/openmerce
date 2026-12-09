import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const NOW = 1_700_000_000_000
const DAY = 86_400_000

const baseList = {
  publicId: "pl_base",
  name: "Basic",
  currency: "USD",
  type: "base",
  priority: 0,
  startsAt: null,
  endsAt: null,
  includesTax: true,
  status: "active",
  createdAt: NOW,
  updatedAt: NOW,
}

const saleList = {
  publicId: "pl_sale",
  name: "Seasonal",
  currency: "EUR",
  type: "sale",
  priority: 3,
  startsAt: NOW,
  endsAt: NOW + DAY,
  includesTax: false,
  status: "expired",
  createdAt: NOW,
  updatedAt: NOW,
}

function handlers(permissions: string[]) {
  return {
    "admin.me": me(permissions),
    "admin.priceLists.list": () => [baseList, saleList],
    "admin.prices.noPrice": () => ({ items: [], nextCursor: null }),
  }
}

describe("PriceListsPage", () => {
  it("lists price lists with type, currency, tax, window and status", async () => {
    const api = mockApi(handlers(["prices:read", "prices:write"]))
    renderApp("/settings/prices?embedded=1")

    expect(await screen.findByRole("cell", { name: "Basic" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Seasonal" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "USD" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "EUR" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Yes" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "expired" })).toBeInTheDocument()
    expect(api.callsTo("admin.priceLists.list")).toHaveLength(1)
  })

  it("creates a price list with the contract fields", async () => {
    const api = mockApi({
      ...handlers(["prices:read", "prices:write"]),
      "admin.priceLists.create": () => ({ ok: true, publicId: "pl_new" }),
    })
    const user = userEvent.setup()
    renderApp("/settings/prices?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Create price list" }))
    const dialog = await screen.findByRole("dialog", { hidden: true })
    await user.type(within(dialog).getByLabelText("Name"), "Wholesale")
    await user.type(within(dialog).getByLabelText("Currency"), "usd")
    await user.click(within(dialog).getByRole("checkbox", { name: "Prices include tax" }))
    await user.click(within(dialog).getByRole("button", { name: "Create price list" }))

    await waitFor(() =>
      expect(api.callsTo("admin.priceLists.create")[0]?.input).toMatchObject({
        name: "Wholesale",
        currency: "USD",
        type: "base",
        includesTax: true,
      }),
    )
  })

  it("hides write actions without prices:write", async () => {
    mockApi(handlers(["prices:read"]))
    renderApp("/settings/prices?embedded=1")

    expect(await screen.findByRole("cell", { name: "Basic" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Create price list" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Edit Basic" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Delete Seasonal" })).not.toBeInTheDocument()
  })
})

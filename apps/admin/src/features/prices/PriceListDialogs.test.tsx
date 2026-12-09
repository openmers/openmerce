import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const NOW = 1_700_000_000_000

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
  endsAt: null,
  includesTax: false,
  status: "active",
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

describe("PriceListDialogs", () => {
  it("edits name, priority, dates and includesTax without sending currency or type", async () => {
    const api = mockApi({
      ...handlers(["prices:read", "prices:write"]),
      "admin.priceLists.update": () => ({ ok: true, publicId: "pl_base" }),
    })
    const user = userEvent.setup()
    renderApp("/settings/prices?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Edit Basic" }))
    const dialog = await screen.findByRole("dialog", { hidden: true })
    const name = within(dialog).getByLabelText("Name")
    await user.clear(name)
    await user.type(name, "Basic Plus")
    const priority = within(dialog).getByLabelText("Priority")
    await user.clear(priority)
    await user.type(priority, "7")
    await user.click(within(dialog).getByRole("checkbox", { name: "Prices include tax" }))
    await user.click(within(dialog).getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(api.callsTo("admin.priceLists.update")[0]?.input).toEqual({
        publicId: "pl_base",
        patch: {
          name: "Basic Plus",
          priority: 7,
          startsAt: null,
          endsAt: null,
          includesTax: false,
        },
      }),
    )
  })

  it("surfaces the API delete error and never offers deleting a base list", async () => {
    mockApi({
      ...handlers(["prices:read", "prices:write"]),
      "admin.priceLists.delete": () => {
        throw new ApiFail("CONFLICT", 409)
      },
    })
    const user = userEvent.setup()
    renderApp("/settings/prices?embedded=1")

    expect(await screen.findByRole("cell", { name: "Basic" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Delete Basic" })).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Delete Seasonal" }))
    const dialog = await screen.findByRole("dialog", { hidden: true })
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))

    expect(
      await within(dialog).findByText(
        "This price list cannot be deleted (the base list is required).",
      ),
    ).toBeInTheDocument()
  })
})

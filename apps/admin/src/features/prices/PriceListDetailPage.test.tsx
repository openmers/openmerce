import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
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

function handlers(permissions: string[]) {
  return {
    "admin.me": me(permissions),
    "admin.priceLists.list": () => [baseList],
    "admin.prices.get": () => [],
  }
}

async function addVariant(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("Variant ID"), "var_1")
  await user.click(screen.getByRole("button", { name: "Add variant" }))
}

describe("PriceListDetailPage", () => {
  it("converts major-unit inputs to minor units and calls prices.set", async () => {
    const api = mockApi({
      ...handlers(["prices:read", "prices:write"]),
      "admin.prices.set": () => [
        { ok: true, index: 0, value: { variantPublicId: "var_1", minQty: 1 } },
      ],
    })
    const user = userEvent.setup()
    renderApp("/settings/prices/pl_base?embedded=1")

    expect(await screen.findByRole("heading", { name: "Basic" })).toBeInTheDocument()
    await addVariant(user)

    const amount = await screen.findByLabelText("Amount var_1")
    await user.clear(amount)
    await user.type(amount, "12.34")
    const compareAt = screen.getByLabelText("Compare at var_1")
    await user.clear(compareAt)
    await user.type(compareAt, "15")
    await user.click(screen.getByRole("button", { name: "Save prices" }))

    await waitFor(() =>
      expect(api.callsTo("admin.prices.set")[0]?.input).toEqual({
        priceListPublicId: "pl_base",
        items: [{ variantPublicId: "var_1", amount: 1234, compareAtAmount: 1500 }],
      }),
    )
    expect(await screen.findByText("Saved")).toBeInTheDocument()
  })

  it("hides the save action and price inputs without prices:write", async () => {
    mockApi(handlers(["prices:read"]))
    const user = userEvent.setup()
    renderApp("/settings/prices/pl_base?embedded=1")

    expect(await screen.findByRole("heading", { name: "Basic" })).toBeInTheDocument()
    await addVariant(user)

    expect(await screen.findByRole("cell", { name: "var_1" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Save prices" })).not.toBeInTheDocument()
    expect(screen.queryByLabelText("Amount var_1")).not.toBeInTheDocument()
  })
})

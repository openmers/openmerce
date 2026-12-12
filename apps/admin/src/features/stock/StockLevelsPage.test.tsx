import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("StockLevelsPage", () => {
  it("lists channel stock, searches, filters to low stock and pages", async () => {
    const api = mockApi({
      "admin.me": me(["stock:read"]),
      "admin.stock.levels.list": () => ({
        items: [
          {
            variantId: "var_1",
            sku: "MUG-1",
            productName: "Coffee mug",
            onHand: 7,
            reserved: 2,
            available: 5,
          },
        ],
        nextCursor: "9",
      }),
    })
    const user = userEvent.setup()
    renderApp("/stock?embedded=1")
    expect(await screen.findByRole("cell", { name: "Coffee mug" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "MUG-1" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.stock.levels.list").at(-1)?.input).toMatchObject({ cursor: "9" }),
    )

    await user.click(screen.getByRole("checkbox", { name: "Low stock only" }))
    await user.type(screen.getByRole("searchbox", { name: "Search stock" }), "mug")
    await waitFor(() =>
      expect(api.callsTo("admin.stock.levels.list").at(-1)?.input).toEqual({
        limit: 20,
        q: "mug",
        lowOnly: true,
      }),
    )
  })
})

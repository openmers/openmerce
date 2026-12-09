import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const levels = [{ location: "loc_1", onHand: 5, reserved: 1, safety: 0, available: 4, version: 1 }]

describe("VariantStockPage", () => {
  it("shows levels and sends the signed delta, then refreshes", async () => {
    const api = mockApi({
      "admin.me": me(["stock:read", "stock:write"]),
      "admin.stock.levels.get": () => levels,
      "admin.stock.levels.adjust": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/settings/stock/var_1?embedded=1")

    expect(await screen.findByRole("cell", { name: "loc_1" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "4" })).toBeInTheDocument()

    await user.type(screen.getByLabelText("Delta"), "-3")
    await user.click(screen.getByRole("button", { name: "Adjust stock" }))

    await waitFor(() =>
      expect(api.callsTo("admin.stock.levels.adjust")[0]?.input).toEqual({
        variantPublicId: "var_1",
        locationPublicId: "loc_1",
        delta: -3,
      }),
    )
    await waitFor(() =>
      expect(api.callsTo("admin.stock.levels.get").length).toBeGreaterThanOrEqual(2),
    )
  })

  it("hides the adjust form without stock:write", async () => {
    mockApi({
      "admin.me": me(["stock:read"]),
      "admin.stock.levels.get": () => levels,
    })
    renderApp("/settings/stock/var_1?embedded=1")

    expect(await screen.findByRole("cell", { name: "loc_1" })).toBeInTheDocument()
    expect(screen.queryByLabelText("Delta")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Adjust stock" })).not.toBeInTheDocument()
  })
})

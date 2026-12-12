import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const base = {
  "admin.me": me(["settings:read", "settings:write", "stock:read"]),
  "admin.backInStock.settings.get": () => ({ enabled: false }),
  "admin.backInStock.settings.update": (input: unknown) => ({
    enabled: (input as { enabled: boolean }).enabled,
  }),
  "admin.backInStock.subscriptions.demand": () => ({
    items: [{ variantId: "v1", productId: "p1", sku: "TEE-RED-M", name: "Red tee", waiting: 7 }],
  }),
}

describe("Back-in-stock settings", () => {
  it("turns alerts on and lists waiting shoppers per variant", async () => {
    const api = mockApi(base)
    const user = userEvent.setup()
    renderApp("/settings/back-in-stock?embedded=1")

    expect(await screen.findByRole("cell", { name: "TEE-RED-M" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Red tee" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "7" })).toBeInTheDocument()

    const toggle = screen.getByRole("switch", { name: "Enable back-in-stock alerts" })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(api.callsTo("admin.backInStock.settings.update")[0]?.input).toEqual({
        enabled: true,
      }),
    )
  })

  it("is read-only without settings:write and hides demand without stock:read", async () => {
    const api = mockApi({ ...base, "admin.me": me(["settings:read"]) })
    renderApp("/settings/back-in-stock?embedded=1")

    expect(
      await screen.findByRole("switch", { name: "Enable back-in-stock alerts" }),
    ).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
    expect(screen.queryByText("Waiting shoppers")).not.toBeInTheDocument()
    expect(api.callsTo("admin.backInStock.subscriptions.demand")).toHaveLength(0)
  })
})

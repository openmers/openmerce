import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const base = {
  "admin.me": me(["settings:read", "settings:write"]),
  "admin.wishlist.settings.get": () => ({ enabled: false }),
  "admin.wishlist.settings.update": (input: unknown) => ({
    enabled: (input as { enabled: boolean }).enabled,
  }),
}

describe("Wishlist settings", () => {
  it("turns favourites on through the API", async () => {
    const api = mockApi(base)
    const user = userEvent.setup()
    renderApp("/settings/wishlist?embedded=1")

    const toggle = await screen.findByRole("switch", { name: "Enable favourites" })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(api.callsTo("admin.wishlist.settings.update")[0]?.input).toEqual({ enabled: true }),
    )
  })

  it("refuses a visitor without settings:write", async () => {
    mockApi({ ...base, "admin.me": me(["settings:read"]) })
    renderApp("/settings/wishlist?embedded=1")

    expect(await screen.findByRole("switch", { name: "Enable favourites" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
  })
})

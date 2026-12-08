import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const settings = {
  maxDays: 14,
  description: "Send it back within the window.",
  customerCanRequest: true,
  autoApprove: false,
}

describe("Return settings", () => {
  it("saves the window and the auto-approve toggle", async () => {
    const api = mockApi({
      "admin.me": me(["settings:read", "settings:write"]),
      "admin.returns.settings.get": () => settings,
      "admin.returns.settings.update": (input) => ({
        ...settings,
        ...(input as Partial<typeof settings>),
      }),
    })
    const user = userEvent.setup()
    renderApp("/settings/returns?embedded=1")

    expect(await screen.findByRole("heading", { name: "Return settings" })).toBeInTheDocument()
    const days = screen.getByLabelText("Return window (days)")
    await user.clear(days)
    await user.type(days, "30")
    await user.click(screen.getByRole("switch", { name: "Auto-approve returns" }))
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(api.callsTo("admin.returns.settings.update")[0]?.input).toEqual({
        maxDays: 30,
        description: "Send it back within the window.",
        customerCanRequest: true,
        autoApprove: true,
      }),
    )
  })

  it("hides Save without settings:write", async () => {
    mockApi({
      "admin.me": me(["settings:read"]),
      "admin.returns.settings.get": () => settings,
    })
    renderApp("/settings/returns?embedded=1")

    expect(await screen.findByLabelText("Return window (days)")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
  })
})

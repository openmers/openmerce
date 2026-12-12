import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const base = {
  "admin.me": me(["settings:read", "settings:write"]),
  "admin.carts.reminder.get": () => ({ enabled: false, delayHours: 24 }),
  "admin.carts.reminder.update": (input: unknown) => input,
}

describe("Abandoned cart reminder settings", () => {
  it("saves the switch and delay through the API", async () => {
    const api = mockApi(base)
    const user = userEvent.setup()
    renderApp("/settings/cart-reminder?embedded=1")

    await user.click(await screen.findByRole("switch", { name: "Send abandoned cart reminders" }))
    const delay = screen.getByLabelText("Delay (hours)")
    await user.clear(delay)
    await user.type(delay, "6")
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(api.callsTo("admin.carts.reminder.update")[0]?.input).toEqual({
        enabled: true,
        delayHours: 6,
      }),
    )
  })

  it("blocks saving a delay outside 1..168 hours", async () => {
    mockApi(base)
    const user = userEvent.setup()
    renderApp("/settings/cart-reminder?embedded=1")

    const delay = await screen.findByLabelText("Delay (hours)")
    await user.clear(delay)
    await user.type(delay, "200")

    expect(screen.getByText(/between 1 and 168/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("is read-only without settings:write", async () => {
    mockApi({ ...base, "admin.me": me(["settings:read"]) })
    renderApp("/settings/cart-reminder?embedded=1")

    expect(
      await screen.findByRole("switch", { name: "Send abandoned cart reminders" }),
    ).toBeDisabled()
    expect(screen.getByLabelText("Delay (hours)")).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
  })
})

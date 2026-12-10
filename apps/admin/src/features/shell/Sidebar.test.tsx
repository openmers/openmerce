import { fireEvent, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("Sidebar", () => {
  it("hides nav items the permission set lacks and keeps Settings out of the main list", async () => {
    mockApi({ "admin.me": me(["orders:read", "channels:read"]) })
    renderApp("/home?embedded=1")

    const nav = await screen.findByRole("navigation", { name: "Main" })
    expect(within(nav).getByRole("link", { name: "Home" })).toBeInTheDocument()
    expect(within(nav).getByRole("link", { name: "Orders" })).toBeInTheDocument()
    expect(within(nav).queryByRole("link", { name: "Products" })).not.toBeInTheDocument()
    expect(within(nav).queryByRole("link", { name: "Channels" })).not.toBeInTheDocument()
    expect(within(nav).getByRole("link", { name: "Settings" })).toBeInTheDocument()
    expect(screen.queryByRole("navigation", { name: "Settings" })).not.toBeInTheDocument()
  })

  it("collapses to a rail and opens the Settings panel on a Settings route", async () => {
    mockApi({ "admin.me": me(["orders:read", "channels:read", "audit:read"]) })
    renderApp("/settings/channels?embedded=1")

    const panel = await screen.findByRole("navigation", { name: "Settings" })
    expect(screen.getByRole("navigation", { name: "Main" })).toHaveClass("w-15")
    expect(within(panel).getByRole("link", { name: "Back to home" })).toBeInTheDocument()
    expect(within(panel).getByRole("link", { name: "Channels" })).toBeInTheDocument()
    expect(within(panel).getByRole("link", { name: "Audit log" })).toBeInTheDocument()
    expect(within(panel).queryByRole("link", { name: "Roles" })).not.toBeInTheDocument()

    fireEvent.change(within(panel).getByLabelText("Filter settings"), {
      target: { value: "aud" },
    })
    expect(within(panel).queryByRole("link", { name: "Channels" })).not.toBeInTheDocument()
    expect(within(panel).getByRole("link", { name: "Audit log" })).toBeInTheDocument()
  })
})

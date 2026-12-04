import { act, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { noteAgentChange } from "./agentChanges"

afterEach(() => vi.unstubAllGlobals())

const adminFrame = () => screen.getByTitle("Admin screen") as HTMLIFrameElement

describe("chat host", () => {
  it("renders the Store, Admin and Code tabs", async () => {
    mockApi({ "admin.me": me([]) })
    renderApp("/")

    const tabs = await screen.findByRole("tablist", { name: "Workspace" })
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Store", "Admin", "Code"])
    expect(screen.getByTitle("Store preview")).toBeInTheDocument()
  })

  it("asks the embedded admin to refetch after an agent change", async () => {
    mockApi({ "admin.me": me([]) })
    renderApp("/s/ses_1?tab=admin")

    await screen.findByRole("tab", { name: "Admin", selected: true })
    const target = adminFrame().contentWindow as Window
    const post = vi.spyOn(target, "postMessage")
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "ready" },
          origin: window.location.origin,
          source: target,
        }),
      )
    })
    act(() => noteAgentChange())
    expect(post).toHaveBeenCalledWith({ type: "dataChanged", keys: [[]] }, window.location.origin)
  })

  it("loads admin screens embedded and follows the frame's reported route", async () => {
    mockApi({ "admin.me": me([]) })
    renderApp("/s/ses_1?tab=admin")

    await screen.findByRole("tab", { name: "Admin", selected: true })
    expect(adminFrame().getAttribute("src")).toBe("/home?embedded=1")

    const data = { type: "routeChanged", path: "/orders" }
    const source = adminFrame().contentWindow as Window
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", { data, origin: window.location.origin, source }),
      )
    })
    expect(screen.getByLabelText("Admin address")).toHaveValue("/orders")
    const panel = screen.getByRole("tabpanel", { name: "Admin" })
    expect(within(panel).getByRole("link", { name: "Open in new tab" })).toHaveAttribute(
      "href",
      "/orders",
    )
  })

  it("redirects a top-level admin route into the host's Admin tab", async () => {
    mockApi({ "admin.me": me(["orders:read"]) })
    const { router } = renderApp("/orders/ord_1")

    await screen.findByRole("tab", { name: "Admin", selected: true })
    expect(router.state.location.pathname).toBe("/")
    expect(router.state.location.search).toEqual({ tab: "admin", path: "/orders/ord_1" })
    expect(adminFrame().getAttribute("src")).toBe("/orders/ord_1?embedded=1")
  })

  it("hides the outer bar in embedded mode and keeps the admin nav", async () => {
    mockApi({ "admin.me": me([]) })
    renderApp("/home?embedded=1")

    expect(await screen.findByRole("navigation", { name: "Main" })).toBeInTheDocument()
    expect(screen.queryByRole("combobox", { name: "Channel" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "User menu" })).not.toBeInTheDocument()
  })

  it("shows the no-key notice and keeps sending disabled", async () => {
    mockApi({ "admin.me": me([]) })
    renderApp("/")

    expect(await screen.findByText("No LLM key configured")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Build" })).toBeDisabled()
    expect(screen.getByLabelText("Message")).toBeDisabled()
    await waitFor(() => expect(screen.getByRole("tab", { name: "Store" })).toBeEnabled())
  })
})

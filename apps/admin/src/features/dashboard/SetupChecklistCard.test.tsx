import { screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("SetupChecklistCard", () => {
  it("lists pending steps with links to their settings screens", async () => {
    mockApi({
      "admin.me": me(["settings:read"]),
      "admin.onboarding.checklist": () => ({
        steps: [
          { key: "payment_method", done: false },
          { key: "product", done: true },
          { key: "domain", done: false },
        ],
        pending: ["payment_method", "domain"],
      }),
    })
    renderApp("/home?embedded=1")

    expect(await screen.findByText("Finish setting up your store")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Add a payment method" })).toHaveAttribute(
      "href",
      expect.stringContaining("/settings/payments"),
    )
    expect(screen.getByRole("link", { name: "Add a store domain" })).toHaveAttribute(
      "href",
      expect.stringContaining("/settings/channels"),
    )
    expect(screen.queryByText("Add a product")).not.toBeInTheDocument()
  })

  it("renders nothing when no step is pending", async () => {
    mockApi({
      "admin.me": me(["settings:read"]),
      "admin.onboarding.checklist": () => ({
        steps: [{ key: "product", done: true }],
        pending: [],
      }),
    })
    renderApp("/home?embedded=1")

    await waitFor(() =>
      expect(screen.queryByText("Finish setting up your store")).not.toBeInTheDocument(),
    )
  })
})

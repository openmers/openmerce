import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi, unauthenticated } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("admin password pages", () => {
  it("links from sign in to the forgot page and confirms without naming the account", async () => {
    const api = mockApi({
      "admin.me": unauthenticated,
      "admin.auth.requestPasswordReset": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    const { router } = renderApp("/login")

    await user.click(await screen.findByRole("link", { name: "Forgot password?" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/forgot-password"))
    await user.type(await screen.findByLabelText("Email"), "ada@example.com")
    await user.click(screen.getByRole("button", { name: "Send reset link" }))

    expect(await screen.findByText(/If an active admin account uses this address/)).toBeVisible()
    expect(api.callsTo("admin.auth.requestPasswordReset")[0]?.input).toEqual({
      email: "ada@example.com",
    })
  })

  it("posts the fragment token with the new password, then goes to sign in", async () => {
    const api = mockApi({
      "admin.me": unauthenticated,
      "admin.auth.resetPassword": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    const { router } = renderApp("/reset-password#token=otk_abc")

    await user.type(await screen.findByLabelText("New password"), "correct-horse")
    await user.click(screen.getByRole("button", { name: "Set password" }))

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"))
    expect(api.callsTo("admin.auth.resetPassword")[0]?.input).toEqual({
      token: "otk_abc",
      password: "correct-horse",
    })
  })

  it("explains an invalid or used reset link", async () => {
    mockApi({
      "admin.me": unauthenticated,
      "admin.auth.resetPassword": () => {
        throw new ApiFail("INVALID_INPUT", 400)
      },
    })
    const user = userEvent.setup()
    renderApp("/reset-password#token=otk_used")

    await user.type(await screen.findByLabelText("New password"), "correct-horse")
    await user.click(screen.getByRole("button", { name: "Set password" }))

    expect(await screen.findByText(/invalid, expired or already used/)).toBeInTheDocument()
  })

  it("changes the own password from the user menu and reports a wrong current one", async () => {
    let attempts = 0
    const api = mockApi({
      "admin.me": me([]),
      "admin.auth.changePassword": () => {
        attempts += 1
        if (attempts === 1) throw new ApiFail("INVALID_INPUT", 400)
        return { ok: true }
      },
    })
    const user = userEvent.setup()
    renderApp("/")

    await user.click(await screen.findByRole("button", { name: "User menu" }))
    await user.click(await screen.findByRole("menuitem", { name: "Change password" }))
    await user.type(await screen.findByLabelText("Current password"), "wrong-horse")
    await user.type(screen.getByLabelText("New password"), "brand-new-horse")
    await user.click(screen.getByRole("button", { name: "Change password" }))
    expect(await screen.findByText("The current password is incorrect.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Change password" }))
    await waitFor(() => expect(api.callsTo("admin.auth.changePassword")).toHaveLength(2))
    expect(api.callsTo("admin.auth.changePassword")[1]?.input).toEqual({
      currentPassword: "wrong-horse",
      newPassword: "brand-new-horse",
    })
  }, 15_000)
})

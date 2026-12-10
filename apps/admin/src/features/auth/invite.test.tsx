import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, mockApi, unauthenticated } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("admin invite accept page", () => {
  it("posts the fragment token with the password, then goes to sign in", async () => {
    const api = mockApi({
      "admin.me": unauthenticated,
      "admin.auth.acceptInvite": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    const { router } = renderApp("/invite#token=otk_abc")

    await user.type(await screen.findByLabelText("New password"), "correct-horse")
    await user.click(screen.getByRole("button", { name: "Set password" }))

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"))
    expect(api.callsTo("admin.auth.acceptInvite")[0]?.input).toEqual({
      token: "otk_abc",
      password: "correct-horse",
    })
  })

  it("removes the token from the address bar but still uses it after a failed try", async () => {
    const api = mockApi({
      "admin.me": unauthenticated,
      "admin.auth.acceptInvite": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    const { router } = renderApp("/invite#token=otk_abc")

    await user.type(await screen.findByLabelText("New password"), "short")
    await user.click(screen.getByRole("button", { name: "Set password" }))
    await waitFor(() => expect(router.state.location.hash).toBe(""))

    await user.clear(screen.getByLabelText("New password"))
    await user.type(screen.getByLabelText("New password"), "correct-horse")
    await user.click(screen.getByRole("button", { name: "Set password" }))
    await waitFor(() =>
      expect(api.callsTo("admin.auth.acceptInvite")[0]?.input).toMatchObject({ token: "otk_abc" }),
    )
  })

  it("rejects a short password before calling the API", async () => {
    const api = mockApi({ "admin.me": unauthenticated })
    const user = userEvent.setup()
    renderApp("/invite#token=otk_abc")

    await user.type(await screen.findByLabelText("New password"), "short")
    await user.click(screen.getByRole("button", { name: "Set password" }))

    expect(await screen.findByText("Use 8 to 128 characters for the password.")).toBeInTheDocument()
    expect(api.callsTo("admin.auth.acceptInvite")).toHaveLength(0)
  })

  it("explains an invalid or used invite", async () => {
    mockApi({
      "admin.me": unauthenticated,
      "admin.auth.acceptInvite": () => {
        throw new ApiFail("INVALID_INPUT", 400)
      },
    })
    const user = userEvent.setup()
    renderApp("/invite#token=otk_used")

    await user.type(await screen.findByLabelText("New password"), "correct-horse")
    await user.click(screen.getByRole("button", { name: "Set password" }))

    expect(await screen.findByText(/invalid, expired or already used/)).toBeInTheDocument()
  })

  it("says the link is incomplete without a token", async () => {
    mockApi({ "admin.me": unauthenticated })
    renderApp("/invite")

    expect(await screen.findByText(/invite link is incomplete/)).toBeInTheDocument()
  })
})

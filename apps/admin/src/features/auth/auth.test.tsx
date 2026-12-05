import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi, unauthenticated } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("admin auth flow", () => {
  it("redirects an unauthenticated visit to login and keeps the target", async () => {
    mockApi({ "admin.me": unauthenticated })
    const { router } = renderApp("/orders")

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/login")
    expect(router.state.location.search).toEqual({ redirect: "/orders" })
  })

  it("signs in, reloads the session and lands on the chat host", async () => {
    let signedIn = false
    const api = mockApi({
      "admin.me": () => (signedIn ? me([])() : unauthenticated()),
      "admin.auth.login": () => {
        signedIn = true
        return { ok: true }
      },
    })
    const user = userEvent.setup()
    const { router } = renderApp("/")

    await user.type(await screen.findByLabelText("Email"), "ada@example.com")
    await user.type(screen.getByLabelText("Password"), "correct-horse")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    expect(await screen.findByRole("tab", { name: "Store" })).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe("/"))
    expect(api.callsTo("admin.auth.login")[0]).toMatchObject({
      input: { email: "ada@example.com", password: "correct-horse" },
      credentials: "include",
    })
  })

  it("shows the mapped message when login fails", async () => {
    mockApi({ "admin.me": unauthenticated, "admin.auth.login": unauthenticated })
    const user = userEvent.setup()
    renderApp("/login")

    await user.type(await screen.findByLabelText("Email"), "ada@example.com")
    await user.type(screen.getByLabelText("Password"), "wrong-password")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    expect(
      await screen.findByText("Your session has ended or the credentials are wrong."),
    ).toBeInTheDocument()
  })

  it("first-run setup posts the admin and the store's currency, language and timezone", async () => {
    const api = mockApi({
      "admin.me": () => {
        throw new ApiFail("SETUP_REQUIRED", 403)
      },
      "admin.setup.taxCountries": () => ({
        taxCountries: [
          { country: "TR", pricesIncludeTax: true },
          { country: "DE", pricesIncludeTax: true },
        ],
      }),
      "admin.setup.create": () => ({ ok: true, adminId: "adm_1" }),
    })
    const user = userEvent.setup({ delay: null })
    const { router } = renderApp("/")

    await user.type(await screen.findByLabelText("Name"), "Ada")
    await user.type(screen.getByLabelText("Email"), "ada@example.com")
    await user.type(screen.getByLabelText("Password"), "correct-horse")
    await user.click(screen.getByRole("combobox", { name: "Currency" }))
    await user.click(await screen.findByRole("option", { name: "TRY" }))
    await user.click(screen.getByRole("combobox", { name: "Language" }))
    await user.click(await screen.findByRole("option", { name: "Türkçe" }))
    await user.click(screen.getByRole("combobox", { name: "Country" }))
    await user.click(await screen.findByRole("option", { name: "Türkiye" }))
    expect(screen.getByRole("switch", { name: "Prices include tax" })).toBeChecked()
    await user.click(screen.getByRole("button", { name: "Create admin" }))

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"))
    expect(api.callsTo("admin.setup.create")[0]?.input).toEqual({
      name: "Ada",
      email: "ada@example.com",
      password: "correct-horse",
      store: {
        currency: "TRY",
        lang: "tr",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        country: "TR",
        pricesIncludeTax: true,
      },
    })
  }, 15_000) // many user-event steps; exceeds 5 s when the full suite runs in parallel
})

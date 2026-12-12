import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const customer = {
  id: "cus_1",
  email: "alice@example.com",
  firstName: "Alice",
  lastName: null,
  phone: null,
  state: "disabled",
  createdAt: 0,
}

describe("CustomersPage filters", () => {
  it("filters by status and tag from the first page, with readable labels", async () => {
    const api = mockApi({
      "admin.me": me(["customers:read"]),
      "admin.customers.list": () => ({ items: [customer], nextCursor: "c2" }),
      "admin.customers.tags.list": () => ({ items: [{ tag: "vip", customerCount: 1 }] }),
    })
    const user = userEvent.setup()
    renderApp("/customers?embedded=1")

    expect(await screen.findByRole("cell", { name: "Disabled" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.customers.list").at(-1)?.input).toMatchObject({ cursor: "c2" }),
    )

    await user.click(screen.getByRole("combobox", { name: "Status filter" }))
    await user.click(await screen.findByRole("option", { name: "Anonymized" }))
    await waitFor(() =>
      expect(api.callsTo("admin.customers.list").at(-1)?.input).toEqual({
        limit: 20,
        state: "anonymized",
      }),
    )

    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.customers.list").at(-1)?.input).toMatchObject({ cursor: "c2" }),
    )
    await user.click(screen.getByRole("combobox", { name: "Tag filter" }))
    await user.click(await screen.findByRole("option", { name: "vip" }))
    await waitFor(() =>
      expect(api.callsTo("admin.customers.list").at(-1)?.input).toEqual({
        limit: 20,
        state: "anonymized",
        tag: "vip",
      }),
    )
  })

  it("warns when the tag options fail to load", async () => {
    mockApi({
      "admin.me": me(["customers:read"]),
      "admin.customers.list": () => ({ items: [customer], nextCursor: null }),
      "admin.customers.tags.list": () => {
        throw new ApiFail("INTERNAL", 500)
      },
    })
    renderApp("/customers?embedded=1")

    expect(await screen.findByText("Could not load tags for the filter.")).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Disabled" })).toBeInTheDocument()
  })
})

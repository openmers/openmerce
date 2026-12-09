import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const tags = [
  { tag: "vip", customerCount: 2 },
  { tag: "wholesale", customerCount: 1 },
]

function base(permissions: string[]) {
  return mockApi({
    "admin.me": me(permissions),
    "admin.customers.list": () => ({ items: [], nextCursor: null }),
    "admin.customers.tags.list": () => ({ items: tags }),
    "admin.customers.tags.rename": () => ({ changed: 2, skipped: 0 }),
  })
}

describe("CustomerTagManager", () => {
  it("lists tags with counts but hides rename controls without customers:write", async () => {
    const api = base(["customers:read"])
    const user = userEvent.setup()
    renderApp("/customers?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Manage tags" }))
    expect(await screen.findByText("2 customers")).toBeInTheDocument()
    expect(api.callsTo("admin.customers.tags.list")[0]?.input).toEqual({})
    expect(screen.queryByRole("button", { name: "Rename or merge vip" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Rename tag" })).not.toBeInTheDocument()
  })

  it("renames a tag after confirming the target", async () => {
    const api = base(["customers:read", "customers:write"])
    const user = userEvent.setup()
    renderApp("/customers?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Manage tags" }))
    await user.click(await screen.findByRole("button", { name: "Rename or merge vip" }))
    await user.type(screen.getByRole("textbox", { name: "New tag name" }), "priority")
    await user.click(screen.getByRole("button", { name: "Rename tag" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.tags.rename")[0]?.input).toEqual({
        from: "vip",
        to: "priority",
      }),
    )
  })
})

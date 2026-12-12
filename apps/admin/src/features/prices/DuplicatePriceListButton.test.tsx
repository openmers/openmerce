import { toast } from "@openmers/ui"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  toast.dismiss()
})

const list = (publicId: string, name: string, type: string) => ({
  publicId,
  name,
  currency: "USD",
  type,
  priority: 0,
  startsAt: null,
  endsAt: null,
  includesTax: true,
  status: "active",
  createdAt: 0,
  updatedAt: 0,
})

function open(permissions: string[], path = "/settings/prices/pl_sale?embedded=1") {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.priceLists.list": () => [
      list("pl_base", "Base", "base"),
      list("pl_sale", "Summer", "sale"),
      list("pl_copy", "Summer (copy)", "sale"),
    ],
    "admin.priceLists.duplicate": () => ({ ok: true, publicId: "pl_copy" }),
  })
  renderApp(path)
  return { api, user: userEvent.setup() }
}

describe("DuplicatePriceListButton", () => {
  it("duplicates the list and opens the copy", async () => {
    const { api, user } = open(["prices:read", "prices:write"])
    await user.click(await screen.findByRole("button", { name: "Duplicate" }))
    await waitFor(() =>
      expect(api.callsTo("admin.priceLists.duplicate")[0]?.input).toEqual({
        publicId: "pl_sale",
      }),
    )
    expect(await screen.findByRole("heading", { name: "Summer (copy)" })).toBeInTheDocument()
  })

  it("is hidden without prices:write", async () => {
    open(["prices:read"])
    expect(await screen.findByRole("heading", { name: "Summer" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull()
  })

  it("is hidden on a base list", async () => {
    open(["prices:read", "prices:write"], "/settings/prices/pl_base?embedded=1")
    expect(await screen.findByRole("heading", { name: "Base" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull()
  })
})

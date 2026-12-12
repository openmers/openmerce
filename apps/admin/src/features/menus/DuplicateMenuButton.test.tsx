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

const menu = (handle: string) => ({
  publicId: handle === "header" ? "mnu_1" : "mnu_copy",
  handle,
  title: "Header",
  version: 0,
  items: [],
  createdAt: 0,
  updatedAt: 0,
})

function open(permissions: string[]) {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.menus.get": (input) => menu((input as { handle: string }).handle),
    "admin.menus.duplicate": () => ({
      ok: true,
      publicId: "mnu_copy",
      handle: "header-copy",
      version: 0,
    }),
  })
  renderApp("/settings/menus/header?embedded=1")
  return { api, user: userEvent.setup() }
}

describe("DuplicateMenuButton", () => {
  it("duplicates the menu and opens the copy", async () => {
    const { api, user } = open(["pages:read", "pages:write"])
    await user.click(await screen.findByRole("button", { name: "Duplicate" }))
    await waitFor(() =>
      expect(api.callsTo("admin.menus.duplicate")[0]?.input).toEqual({ handle: "header" }),
    )
    expect(await screen.findByRole("heading", { name: "header-copy" })).toBeInTheDocument()
  })

  it("is hidden without pages:write", async () => {
    open(["pages:read"])
    expect(await screen.findByRole("heading", { name: "header" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull()
  })
})

import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { MENUS_PAGE_SIZE } from "./MenusPage"

afterEach(() => vi.unstubAllGlobals())

type Node = {
  label: string
  targetType: "url" | "collection" | "product"
  target: string
  position: number
  broken: boolean
  children: Node[]
}

const node = (label: string, extra: Partial<Node> = {}): Node => ({
  label,
  targetType: "url",
  target: "/",
  position: 0,
  broken: false,
  children: [],
  ...extra,
})

const menu = (n: number) => ({
  publicId: `mn_${n}`,
  handle: `menu-${n}`,
  title: `Menu ${n}`,
  version: 0,
  createdAt: 0,
  updatedAt: 1,
})

const list = () => ({ items: [menu(1), menu(2)], nextCursor: null })

const detail = (input: unknown) => {
  const { handle } = input as { handle: string }
  const items =
    handle === "menu-1"
      ? [node("Home"), node("Shop", { targetType: "collection", children: [node("Sale")] })]
      : [node("Home")]
  return {
    publicId: `mn_${handle.slice(-1)}`,
    handle,
    title: `Menu ${handle.slice(-1)}`,
    version: 0,
    items,
    createdAt: 0,
    updatedAt: 1,
  }
}

describe("MenusPage", () => {
  it("lists handle, title and item count of the active channel", async () => {
    const api = mockApi({
      "admin.me": me(["pages:read"]),
      "admin.menus.list": list,
      "admin.menus.get": detail,
    })
    renderApp("/settings/menus?embedded=1")

    expect(await screen.findByRole("cell", { name: "menu-1" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Menu 2" })).toBeInTheDocument()
    expect(await screen.findByRole("cell", { name: "3" })).toBeInTheDocument()
    expect(await screen.findByRole("cell", { name: "1" })).toBeInTheDocument()
    expect(api.callsTo("admin.menus.list")[0]?.input).toEqual({ limit: MENUS_PAGE_SIZE })
  })

  it("hides create and delete without pages:write", async () => {
    mockApi({
      "admin.me": me(["pages:read"]),
      "admin.menus.list": () => ({ items: [], nextCursor: null }),
    })
    renderApp("/settings/menus?embedded=1")

    expect(await screen.findByText("No menus")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "New menu" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument()
  })

  it("confirms before deleting a menu", async () => {
    const api = mockApi({
      "admin.me": me(["pages:read", "pages:write"]),
      "admin.menus.list": list,
      "admin.menus.get": detail,
      "admin.menus.delete": () => ({ ok: true, publicId: "mn_1" }),
    })
    const user = userEvent.setup()
    renderApp("/settings/menus?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Delete menu-1" }))
    expect(await screen.findByText("Delete menu")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Delete" }))

    await waitFor(() => expect(api.callsTo("admin.menus.delete")).toHaveLength(1))
    expect(api.callsTo("admin.menus.delete")[0]?.input).toEqual({ handle: "menu-1" })
  })
})

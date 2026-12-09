import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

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

const detail = () => ({
  publicId: "mn_1",
  handle: "header",
  title: "Header",
  version: 3,
  items: [
    node("Home"),
    node("Shop", {
      targetType: "collection",
      target: "col_missing",
      broken: true,
      children: [node("Sale", { targetType: "product", target: "prd_1" })],
    }),
  ],
  createdAt: 0,
  updatedAt: 1,
})

describe("MenuEdit", () => {
  it("saves the whole nested tree with the loaded version and shows broken targets", async () => {
    const saved = vi.fn(() => ({ ok: true, publicId: "mn_1", handle: "header", version: 4 }))
    const api = mockApi({
      "admin.me": me(["pages:read", "pages:write"]),
      "admin.menus.get": detail,
      "admin.menus.set": saved,
    })
    const user = userEvent.setup()
    renderApp("/settings/menus/header?embedded=1")

    expect(await screen.findByText("Broken target")).toBeInTheDocument()
    const title = screen.getByLabelText("Title")
    await user.clear(title)
    await user.type(title, "Main navigation")
    const labels = screen.getAllByLabelText("Label")
    await user.clear(labels[0] as HTMLElement)
    await user.type(labels[0] as HTMLElement, "Start")
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(api.callsTo("admin.menus.set")).toHaveLength(1))
    expect(api.callsTo("admin.menus.set")[0]?.input).toEqual({
      handle: "header",
      title: "Main navigation",
      version: 3,
      items: [
        { label: "Start", targetType: "url", target: "/" },
        {
          label: "Shop",
          targetType: "collection",
          target: "col_missing",
          children: [{ label: "Sale", targetType: "product", target: "prd_1" }],
        },
      ],
    })
  })

  it("is read-only without pages:write", async () => {
    mockApi({
      "admin.me": me(["pages:read"]),
      "admin.menus.get": detail,
    })
    renderApp("/settings/menus/header?embedded=1")

    expect(await screen.findByLabelText("Title")).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add child" })).not.toBeInTheDocument()
  })

  it("shows a conflict message when the version is stale", async () => {
    mockApi({
      "admin.me": me(["pages:read", "pages:write"]),
      "admin.menus.get": detail,
      "admin.menus.set": () => {
        throw new ApiFail("CONFLICT", 409)
      },
    })
    const user = userEvent.setup()
    renderApp("/settings/menus/header?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Save" }))
    expect(await screen.findByText(/changed by someone else/)).toBeInTheDocument()
  })
})

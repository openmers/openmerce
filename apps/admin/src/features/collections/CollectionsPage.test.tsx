import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { COLLECTIONS_PAGE_SIZE } from "./CollectionsPage"

afterEach(() => vi.unstubAllGlobals())

const item = (n: number, parentId: string | null = null) => ({
  publicId: `col_${n}`,
  version: 0,
  parentId,
  position: n,
  name: `Collection ${n}`,
  slug: `collection-${n}`,
  productCount: n === 2 ? 3 : 0,
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [item(3)], nextCursor: null }
  const items = [
    item(1),
    item(2, "col_1"),
    ...Array.from({ length: COLLECTIONS_PAGE_SIZE - 2 }, (_, i) => item(i + 4)),
  ]
  return { items, nextCursor: "c2" }
}

describe("CollectionsPage", () => {
  it("renders rows with product counts and requests the next page", async () => {
    const api = mockApi({ "admin.me": me(["products:read"]), "admin.collections.list": list })
    const user = userEvent.setup()
    renderApp("/collections?embedded=1")

    expect(await screen.findByRole("cell", { name: "Collection 1" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Collection 2" })).toBeInTheDocument()
    expect(screen.getByText("3")).toBeInTheDocument()
    expect(api.callsTo("admin.collections.list")[0]?.input).toEqual({
      limit: COLLECTIONS_PAGE_SIZE,
    })

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Collection 3" })).toBeInTheDocument()
    expect(api.callsTo("admin.collections.list")[1]?.input).toEqual({
      cursor: "c2",
      limit: COLLECTIONS_PAGE_SIZE,
    })
  })

  it("sends the typed search term from the first page", async () => {
    const api = mockApi({ "admin.me": me(["products:read"]), "admin.collections.list": list })
    const user = userEvent.setup()
    renderApp("/collections?embedded=1")
    await screen.findByRole("cell", { name: "Collection 1" })

    await user.click(screen.getByPlaceholderText("Search name or slug"))
    // Paste in one event: typing key by key races the search debounce on a loaded machine.
    await user.paste("summer")

    await waitFor(() =>
      expect(api.callsTo("admin.collections.list").at(-1)?.input).toEqual({
        limit: COLLECTIONS_PAGE_SIZE,
        q: "summer",
      }),
    )
  })

  it("hides the create button without products:write and shows the mapped error", async () => {
    mockApi({
      "admin.me": me(["products:read"]),
      "admin.collections.list": () => {
        throw new ApiFail("FORBIDDEN", 403)
      },
    })
    renderApp("/collections?embedded=1")

    await waitFor(() =>
      expect(screen.getByText("You do not have permission for this action.")).toBeInTheDocument(),
    )
    expect(screen.queryByRole("button", { name: "New collection" })).not.toBeInTheDocument()
  })
})

import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { POSTS_PAGE_SIZE } from "./PostsPage"

afterEach(() => vi.unstubAllGlobals())

const item = (n: number) => ({
  publicId: `post_${n}`,
  version: 0,
  status: n === 2 ? "published" : "draft",
  title: `Post ${n}`,
  slug: `post-${n}`,
  publishedAt: n === 2 ? 1_700_000_000_000 : null,
  channelIds: ["chn_main"],
  tagIds: [],
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [item(3)], nextCursor: null }
  const items = [
    item(1),
    item(2),
    ...Array.from({ length: POSTS_PAGE_SIZE - 2 }, (_, i) => item(i + 4)),
  ]
  return { items, nextCursor: "c2" }
}

describe("PostsPage", () => {
  it("renders rows with status and requests the next page", async () => {
    const api = mockApi({ "admin.me": me(["pages:read"]), "admin.posts.list": list })
    const user = userEvent.setup()
    renderApp("/blog?embedded=1")

    expect(await screen.findByRole("cell", { name: "Post 1" })).toBeInTheDocument()
    expect(screen.getAllByText("Published").length).toBeGreaterThan(0)
    expect(api.callsTo("admin.posts.list")[0]?.input).toEqual({ limit: POSTS_PAGE_SIZE })

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Post 3" })).toBeInTheDocument()
  })

  it("sends the typed search term from the first page", async () => {
    const api = mockApi({ "admin.me": me(["pages:read"]), "admin.posts.list": list })
    const user = userEvent.setup()
    renderApp("/blog?embedded=1")
    await screen.findByRole("cell", { name: "Post 1" })

    await user.click(screen.getByPlaceholderText("Search title"))
    // Paste in one event: typing key by key races the search debounce on a loaded machine.
    await user.paste("hello")

    await waitFor(() =>
      expect(api.callsTo("admin.posts.list").at(-1)?.input).toEqual({
        limit: POSTS_PAGE_SIZE,
        q: "hello",
      }),
    )
  })

  it("hides the create button without pages:write and shows the mapped error", async () => {
    mockApi({
      "admin.me": me(["pages:read"]),
      "admin.posts.list": () => {
        throw new ApiFail("FORBIDDEN", 403)
      },
    })
    renderApp("/blog?embedded=1")

    await waitFor(() =>
      expect(screen.getByText("You do not have permission for this action.")).toBeInTheDocument(),
    )
    expect(screen.queryByRole("button", { name: "New post" })).not.toBeInTheDocument()
  })

  it("filters by status and resets paging", async () => {
    const api = mockApi({ "admin.me": me(["pages:read"]), "admin.posts.list": list })
    const user = userEvent.setup()
    renderApp("/blog?embedded=1")
    await screen.findByRole("cell", { name: "Post 1" })
    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.posts.list").at(-1)?.input).toMatchObject({ cursor: "c2" }),
    )

    await user.click(screen.getByRole("combobox", { name: "Status filter" }))
    await user.click(await screen.findByRole("option", { name: "Draft" }))
    await waitFor(() =>
      expect(api.callsTo("admin.posts.list").at(-1)?.input).toEqual({
        limit: POSTS_PAGE_SIZE,
        status: "draft",
      }),
    )
  })
})

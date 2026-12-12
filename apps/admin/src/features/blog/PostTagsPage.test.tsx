import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { TAGS_PAGE_SIZE } from "./PostTagsPage"

afterEach(() => vi.unstubAllGlobals())

const tag = (n: number) => ({
  publicId: `ptag_${n}`,
  name: n === 2 ? "" : `Tag ${n}`,
  slug: `tag-${n}`,
  createdAt: 0,
  updatedAt: 0,
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [tag(3)], nextCursor: null }
  return { items: [tag(1), tag(2)], nextCursor: "c2" }
}

describe("PostTagsPage", () => {
  it("renders rows and requests the next page", async () => {
    const api = mockApi({ "admin.me": me(["pages:read"]), "admin.postTags.list": list })
    const user = userEvent.setup()
    renderApp("/blog/tags?embedded=1")

    expect(await screen.findByRole("cell", { name: "Tag 1" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "tag-2" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "—" })).toBeInTheDocument()
    expect(api.callsTo("admin.postTags.list")[0]?.input).toEqual({ limit: TAGS_PAGE_SIZE })

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Tag 3" })).toBeInTheDocument()
  })

  it("shows the empty state", async () => {
    mockApi({
      "admin.me": me(["pages:read"]),
      "admin.postTags.list": () => ({ items: [], nextCursor: null }),
    })
    renderApp("/blog/tags?embedded=1")

    expect(await screen.findByText("No tags")).toBeInTheDocument()
  })

  it("hides the create button without pages:write and shows the mapped error", async () => {
    mockApi({
      "admin.me": me(["pages:read"]),
      "admin.postTags.list": () => {
        throw new ApiFail("FORBIDDEN", 403)
      },
    })
    renderApp("/blog/tags?embedded=1")

    await waitFor(() =>
      expect(screen.getByText("You do not have permission for this action.")).toBeInTheDocument(),
    )
    expect(screen.queryByRole("button", { name: "New tag" })).not.toBeInTheDocument()
  })

  it("shows the create button with pages:write", async () => {
    mockApi({ "admin.me": me(["pages:read", "pages:write"]), "admin.postTags.list": list })
    renderApp("/blog/tags?embedded=1")

    expect(await screen.findByRole("button", { name: "New tag" })).toBeInTheDocument()
  })
})

import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { PAGES_PAGE_SIZE } from "./PagesPage"

afterEach(() => vi.unstubAllGlobals())

const item = (n: number) => ({
  publicId: `pg_${n}`,
  version: 0,
  status: n === 2 ? "published" : "draft",
  title: `Page ${n}`,
  slug: `page-${n}`,
  channelIds: ["chn_main"],
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [item(3)], nextCursor: null }
  const items = [
    item(1),
    item(2),
    ...Array.from({ length: PAGES_PAGE_SIZE - 2 }, (_, i) => item(i + 4)),
  ]
  return { items, nextCursor: "c2" }
}

describe("PagesPage", () => {
  it("renders rows with status and channel, and requests the next page", async () => {
    const api = mockApi({ "admin.me": me(["pages:read"]), "admin.pages.list": list })
    const user = userEvent.setup()
    renderApp("/pages?embedded=1")

    expect(await screen.findByRole("cell", { name: "Page 1" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Page 2" })).toBeInTheDocument()
    expect(screen.getAllByText("Published").length).toBeGreaterThan(0)
    expect(api.callsTo("admin.pages.list")[0]?.input).toEqual({ limit: PAGES_PAGE_SIZE })

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Page 3" })).toBeInTheDocument()
    expect(api.callsTo("admin.pages.list")[1]?.input).toEqual({
      cursor: "c2",
      limit: PAGES_PAGE_SIZE,
    })
  })

  it("asks for a published page instead of empty legal role selects", async () => {
    mockApi({
      "admin.me": me(["pages:read", "pages:write"]),
      "admin.pages.list": () => ({
        items: [{ ...item(1), status: "draft" }],
        nextCursor: null,
      }),
      "admin.pages.legalRoles.get": () => ({}),
    })
    renderApp("/pages?embedded=1")

    expect(await screen.findByText("Publish a page first.")).toBeInTheDocument()
    // Only the status filter; no legal role selects.
    expect(screen.queryAllByRole("combobox")).toHaveLength(1)
  })

  it("hides the create button without pages:write and shows the mapped error", async () => {
    mockApi({
      "admin.me": me(["pages:read"]),
      "admin.pages.list": () => {
        throw new ApiFail("FORBIDDEN", 403)
      },
    })
    renderApp("/pages?embedded=1")

    await waitFor(() =>
      expect(screen.getByText("You do not have permission for this action.")).toBeInTheDocument(),
    )
    expect(screen.queryByRole("button", { name: "New page" })).not.toBeInTheDocument()
  })

  it("searches titles and filters by status, back to the first page", async () => {
    const api = mockApi({ "admin.me": me(["pages:read"]), "admin.pages.list": list })
    const user = userEvent.setup()
    renderApp("/pages?embedded=1")
    expect(await screen.findByRole("cell", { name: "Page 1" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Page 3" })).toBeInTheDocument()

    const input = screen.getByPlaceholderText("Search title")
    await user.click(input)
    await user.paste("ship")
    await waitFor(() =>
      expect(api.callsTo("admin.pages.list").map((call) => call.input)).toContainEqual({
        limit: PAGES_PAGE_SIZE,
        q: "ship",
      }),
    )

    await user.click(screen.getByRole("combobox", { name: "Status filter" }))
    await user.click(await screen.findByRole("option", { name: "Published" }))
    await waitFor(() =>
      expect(api.callsTo("admin.pages.list").map((call) => call.input)).toContainEqual({
        limit: PAGES_PAGE_SIZE,
        q: "ship",
        status: "published",
      }),
    )
  })
})

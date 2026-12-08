import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { REDIRECTS_PAGE_SIZE } from "./RedirectsPage"

afterEach(() => vi.unstubAllGlobals())

const redirect = (n: number) => ({
  fromPath: `/old-${n}`,
  toPath: `/new-${n}`,
  status: 301 as const,
  source: "manual" as const,
  hits: 0,
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

describe("RedirectsPage", () => {
  it("lists redirects and pages with the returned cursor", async () => {
    const api = mockApi({
      "admin.me": me(["settings:read"]),
      "admin.redirects.list": (input: unknown) => {
        const { cursor } = input as { cursor?: string }
        if (cursor === "next") return { items: [redirect(99)], nextCursor: null }
        const items = Array.from({ length: REDIRECTS_PAGE_SIZE }, (_, index) => redirect(index + 1))
        return { items, nextCursor: "next" }
      },
    })
    const user = userEvent.setup()
    renderApp("/settings/redirects?embedded=1")

    expect(await screen.findByRole("cell", { name: "/old-1" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "/new-1" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "/old-99" })).toBeInTheDocument()
    expect(api.callsTo("admin.redirects.list")[1]?.input).toEqual({
      cursor: "next",
      limit: REDIRECTS_PAGE_SIZE,
    })
  })

  it("hides the write actions without settings:write", async () => {
    mockApi({
      "admin.me": me(["settings:read"]),
      "admin.redirects.list": () => ({ items: [redirect(1)], nextCursor: null }),
    })
    renderApp("/settings/redirects?embedded=1")

    expect(await screen.findByRole("cell", { name: "/old-1" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument()
  })

  it("adds a redirect and imports pasted rows", async () => {
    const api = mockApi({
      "admin.me": me(["settings:read", "settings:write"]),
      "admin.redirects.list": () => ({ items: [redirect(1)], nextCursor: null }),
      "admin.redirects.create": () => ({
        ok: true,
        fromPath: "/from",
        toPath: "/to",
        status: 301,
      }),
      "admin.redirects.import": () => ({ items: [], created: 0, skipped: 0 }),
    })
    const user = userEvent.setup()
    renderApp("/settings/redirects?embedded=1")

    await user.type(await screen.findByLabelText("From"), "/from")
    await user.type(screen.getByLabelText("To"), "/to")
    await user.click(screen.getByRole("button", { name: "Add" }))
    await waitFor(() =>
      expect(api.callsTo("admin.redirects.create")[0]?.input).toEqual({
        fromPath: "/from",
        toPath: "/to",
        status: 301,
      }),
    )

    await user.type(screen.getByLabelText("Import"), "/one /target-one\n/two /target-two")
    await user.click(screen.getByRole("button", { name: "Import" }))
    await waitFor(() =>
      expect(api.callsTo("admin.redirects.import")[0]?.input).toEqual({
        items: [
          { fromPath: "/one", toPath: "/target-one" },
          { fromPath: "/two", toPath: "/target-two" },
        ],
      }),
    )
  })
})

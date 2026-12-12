import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { FACETS_PAGE_SIZE } from "./FacetsPage"

afterEach(() => vi.unstubAllGlobals())

const facet = (n: number) => ({
  code: `facet_${n}`,
  private: n % 2 === 0,
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [facet(99)], nextCursor: null }
  const items = Array.from({ length: FACETS_PAGE_SIZE }, (_, index) => facet(index + 1))
  return { items, nextCursor: "c2" }
}

function handlers(permissions: string[]) {
  return {
    "admin.me": me(permissions),
    "admin.facets.list": list,
  }
}

describe("FacetsPage", () => {
  it("lists facets with the private badge and pages with the returned cursor", async () => {
    const api = mockApi(handlers(["products:read"]))
    const user = userEvent.setup()
    renderApp("/settings/facets?embedded=1")

    expect(await screen.findByRole("cell", { name: "facet_1" })).toBeInTheDocument()
    expect(api.callsTo("admin.facets.list")[0]?.input).toEqual({ limit: FACETS_PAGE_SIZE })
    expect((await screen.findAllByText("Private")).length).toBeGreaterThan(0)

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "facet_99" })).toBeInTheDocument()
    expect(api.callsTo("admin.facets.list")[1]?.input).toEqual({
      cursor: "c2",
      limit: FACETS_PAGE_SIZE,
    })
  })

  it("hides the create action without products:write", async () => {
    mockApi(handlers(["products:read"]))
    renderApp("/settings/facets?embedded=1")

    expect(await screen.findByRole("cell", { name: "facet_1" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "New facet" })).not.toBeInTheDocument()
  })

  it("shows the create action with products:write", async () => {
    mockApi(handlers(["products:read", "products:write"]))
    renderApp("/settings/facets?embedded=1")

    expect(await screen.findByRole("button", { name: "New facet" })).toBeInTheDocument()
  })

  it("searches name or code from the first page", async () => {
    const api = mockApi(handlers(["products:read"]))
    const user = userEvent.setup()
    renderApp("/settings/facets?embedded=1")
    expect(await screen.findByRole("cell", { name: "facet_1" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "facet_99" })).toBeInTheDocument()

    await user.click(screen.getByPlaceholderText("Search name or code"))
    await user.paste("col")
    await waitFor(() =>
      expect(api.callsTo("admin.facets.list").at(-1)?.input).toEqual({
        limit: FACETS_PAGE_SIZE,
        q: "col",
      }),
    )
  })
})

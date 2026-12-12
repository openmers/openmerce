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

const page = (publicId: string, title: string) => ({
  publicId,
  version: 0,
  status: "draft",
  robots: null,
  translations: [
    { lang: "en", title, slug: "about", bodyMd: "", seoTitle: null, seoDescription: null },
  ],
  channelIds: [],
  createdAt: 0,
  updatedAt: 0,
})

function open(permissions: string[]) {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.pages.get": (input) =>
      (input as { publicId: string }).publicId === "pg_1"
        ? page("pg_1", "About")
        : page("pg_copy", "About (copy)"),
    "admin.pages.duplicate": () => ({ ok: true, publicId: "pg_copy", version: 0 }),
  })
  renderApp("/pages/pg_1?embedded=1")
  return { api, user: userEvent.setup() }
}

describe("DuplicatePageButton", () => {
  it("duplicates the page and opens the copy", async () => {
    const { api, user } = open(["pages:read", "pages:write"])
    await user.click(await screen.findByRole("button", { name: "Duplicate" }))
    await waitFor(() =>
      expect(api.callsTo("admin.pages.duplicate")[0]?.input).toEqual({ publicId: "pg_1" }),
    )
    expect(await screen.findByRole("heading", { name: "About (copy)" })).toBeInTheDocument()
  })

  it("is hidden without pages:write", async () => {
    open(["pages:read"])
    expect(await screen.findByRole("heading", { name: "About" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull()
  })
})

import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const items = [
  {
    id: "med_img",
    bucket: "public",
    mime: "image/png",
    bytes: 2048,
    image: { url: "https://cdn.test/med_img.png", width: 10, height: 10, srcset: null },
    createdAt: 0,
  },
  {
    id: "med_pdf",
    bucket: "private",
    mime: "application/pdf",
    bytes: 512,
    image: null,
    createdAt: 0,
  },
]

describe("MediaPage", () => {
  it("lists files with preview and size, and pages", async () => {
    const api = mockApi({
      "admin.me": me(["media:read"]),
      "admin.media.list": () => ({ items, nextCursor: "c2" }),
    })
    const user = userEvent.setup()
    const { container } = renderApp("/media?embedded=1")
    expect(await screen.findByRole("cell", { name: "med_img" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "2.0 KB" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "512 B" })).toBeInTheDocument()
    expect(container.querySelector('img[src="https://cdn.test/med_img.png"]')).not.toBeNull()
    expect(screen.queryByRole("button", { name: "Delete med_img" })).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.media.list").at(-1)?.input).toMatchObject({ cursor: "c2" }),
    )
  })

  it("deletes a file after confirm", async () => {
    const api = mockApi({
      "admin.me": me(["media:read", "media:write"]),
      "admin.media.list": () => ({ items, nextCursor: null }),
      "admin.media.delete": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/media?embedded=1")
    await user.click(await screen.findByRole("button", { name: "Delete med_pdf" }))
    expect(api.callsTo("admin.media.delete")).toHaveLength(0)
    await user.click(await screen.findByRole("button", { name: "Delete" }))
    await waitFor(() =>
      expect(api.callsTo("admin.media.delete").at(-1)?.input).toEqual({ id: "med_pdf" }),
    )
  })

  it("explains when a file is still in use", async () => {
    mockApi({
      "admin.me": me(["media:read", "media:write"]),
      "admin.media.list": () => ({ items, nextCursor: null }),
      "admin.media.delete": () => {
        throw new ApiFail("CONFLICT", 409)
      },
    })
    const user = userEvent.setup()
    renderApp("/media?embedded=1")
    await user.click(await screen.findByRole("button", { name: "Delete med_img" }))
    await user.click(await screen.findByRole("button", { name: "Delete" }))
    expect(await screen.findByText(/still used by a product/)).toBeInTheDocument()
  })
})

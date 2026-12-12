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

const post = (publicId: string, title: string) => ({
  publicId,
  version: 0,
  status: "draft",
  publishedAt: null,
  authorName: null,
  robots: null,
  coverMediaId: null,
  cover: null,
  translations: [
    {
      lang: "en",
      title,
      slug: "hello",
      excerpt: null,
      bodyMd: "",
      seoTitle: null,
      seoDescription: null,
    },
  ],
  channelIds: [],
  tagIds: [],
  createdAt: 0,
  updatedAt: 0,
})

function open(permissions: string[]) {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.posts.get": (input) =>
      (input as { publicId: string }).publicId === "post_1"
        ? post("post_1", "Hello")
        : post("post_copy", "Hello (copy)"),
    "admin.postTags.list": () => ({ items: [], nextCursor: null }),
    "admin.posts.duplicate": () => ({ ok: true, publicId: "post_copy", version: 0 }),
  })
  renderApp("/blog/post_1?embedded=1")
  return { api, user: userEvent.setup() }
}

describe("DuplicatePostButton", () => {
  it("duplicates the post and opens the copy", async () => {
    const { api, user } = open(["pages:read", "pages:write"])
    await user.click(await screen.findByRole("button", { name: "Duplicate" }))
    await waitFor(() =>
      expect(api.callsTo("admin.posts.duplicate")[0]?.input).toEqual({ publicId: "post_1" }),
    )
    expect(await screen.findByRole("heading", { name: "Hello (copy)" })).toBeInTheDocument()
  })

  it("is hidden without pages:write", async () => {
    open(["pages:read"])
    expect(await screen.findByRole("heading", { name: "Hello" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull()
  })
})

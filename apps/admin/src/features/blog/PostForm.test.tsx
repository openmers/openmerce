import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PostForm } from "./PostForm"
import { emptyPost } from "./postsForm"

describe("PostForm cover", () => {
  it("renders the cover selector and previews the chosen image", () => {
    const values = { ...emptyPost(["en"]), coverMediaId: "med_1" }
    const { container } = render(
      <PostForm
        mode="create"
        values={values}
        errors={{}}
        canSave={false}
        pending={false}
        channelIds={[]}
        tagIds={[]}
        media={[{ publicId: "med_1", url: "https://media.test/public/cover.png" }]}
        onChange={() => undefined}
        onChannelChange={() => undefined}
        onTagChange={() => undefined}
        onSubmit={() => undefined}
      />,
    )

    expect(screen.getByText("Cover image")).toBeInTheDocument()
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://media.test/public/cover.png",
    )
  })
})

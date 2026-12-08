import { describe, expect, it } from "vitest"
import { renderMarkdown } from "./markdown"

describe("page Markdown preview", () => {
  it("renders Markdown and never raw HTML", () => {
    expect(renderMarkdown("Hello **world**")).toContain("<strong>world</strong>")
    expect(renderMarkdown("<script>alert(1)</script>")).not.toContain("<script")
  })

  it("rejects javascript: links", () => {
    const html = renderMarkdown("[x](javascript:alert(1))")
    expect(html).not.toContain("<a")
    expect(html).not.toContain("href")
  })
})

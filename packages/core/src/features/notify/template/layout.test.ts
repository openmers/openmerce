import { describe, expect, it } from "vitest"
import { wrapEmail } from "./layout"

describe("wrapEmail", () => {
  it("wraps the body, escapes the shop name and uses hex colours", () => {
    const html = wrapEmail("<p>Hi</p>", "A <b> & Co")
    expect(html).toContain("<p>Hi</p>")
    expect(html).toContain("A &#60;b&#62; &#38; Co")
    expect(html).toContain("background:#f8fafc")
    expect(html).not.toContain("rgba")
  })

  it("leaves a full document untouched", () => {
    const own = "<html><body>mine</body></html>"
    expect(wrapEmail(own, "Shop")).toBe(own)
  })
})

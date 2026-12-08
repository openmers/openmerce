import { describe, expect, it } from "vitest"
import { DISALLOWED_PATHS, robotsTxt } from "./robots"

describe("robots.txt", () => {
  it("allows everything, blocks the account paths and points at the absolute sitemap", () => {
    const text = robotsTxt("https://shop.test")
    const lines = text.trimEnd().split("\n")
    expect(lines[0]).toBe("User-agent: *")
    expect(lines[1]).toBe("Allow: /")
    for (const path of DISALLOWED_PATHS) expect(lines).toContain(`Disallow: ${path}`)
    expect(text).toContain("Sitemap: https://shop.test/sitemap.xml")
  })

  it("normalizes a trailing slash on the origin", () => {
    expect(robotsTxt("https://shop.test/")).toContain("Sitemap: https://shop.test/sitemap.xml")
  })
})

import { describe, expect, it } from "vitest"
import { articleJsonLd, jsonLdScript } from "./jsonld"

describe("JSON-LD", () => {
  it("serializes an Article and escapes < so a title cannot close the script tag", () => {
    const data = articleJsonLd({
      headline: "</script><script>alert(1)</script>",
      description: "desc",
      datePublished: 0,
      dateModified: 1000,
      authorName: "Ada",
      lang: "en",
      canonicalUrl: "https://shop.test/blog/x",
    })
    const text = jsonLdScript(data)
    expect(text).not.toContain("</script>")
    expect(text).toContain("\\u003c/script>")
    expect(JSON.parse(text)).toMatchObject({ "@type": "Article", headline: data.headline })
  })
})

import { describe, expect, it } from "vitest"
import { type BlogFeedItem, type BlogFeedOptions, buildBlogFeed } from "./blogFeed"

const options: BlogFeedOptions = {
  origin: "https://shop.test",
  lang: "en",
  defaultLang: "tr",
  title: "News & notes",
  description: "Posts <all>",
}

function post(overrides: Partial<BlogFeedItem> = {}): BlogFeedItem {
  return {
    title: "Hello",
    slug: "hello",
    excerpt: "First post",
    publishedAt: Date.UTC(2026, 0, 2, 3, 4, 5),
    ...overrides,
  }
}

describe("buildBlogFeed", () => {
  it("emits an RSS 2.0 channel with absolute links and RFC 822 dates", () => {
    const xml = buildBlogFeed([post()], options)
    expect(xml).toContain('<rss version="2.0">')
    expect(xml).toContain("<title>News &amp; notes</title>")
    expect(xml).toContain("<description>Posts &lt;all&gt;</description>")
    expect(xml).toContain("<link>https://shop.test/en/blog</link>")
    expect(xml).toContain("<link>https://shop.test/en/blog/hello</link>")
    expect(xml).toContain('<guid isPermaLink="true">https://shop.test/en/blog/hello</guid>')
    expect(xml).toContain("<pubDate>Fri, 02 Jan 2026 03:04:05 GMT</pubDate>")
  })

  it("escapes text and strips invalid XML control characters", () => {
    const xml = buildBlogFeed(
      [post({ title: `A & B < C > "D" 'E'\u0001`, excerpt: "x & y\u0000" })],
      options,
    )
    expect(xml).toContain("<title>A &amp; B &lt; C &gt; &quot;D&quot; &apos;E&apos;</title>")
    expect(xml).toContain("<description>x &amp; y</description>")
    expect(xml).not.toContain("\u0001")
    expect(xml).not.toContain("\u0000")
  })

  it("orders newest first and skips empty slugs and missing excerpts", () => {
    const xml = buildBlogFeed(
      [
        post({ slug: "old", publishedAt: 1000, excerpt: null }),
        post({ slug: "new", publishedAt: 3000 }),
        post({ slug: "", publishedAt: 2000 }),
      ],
      options,
    )
    expect(xml.indexOf("/blog/new<")).toBeLessThan(xml.indexOf("/blog/old<"))
    expect(xml.match(/<item>/g)).toHaveLength(2)
    expect(xml.match(/<description>/g)).toHaveLength(2)
  })

  it("keeps the channel valid with no posts", () => {
    const xml = buildBlogFeed([], { ...options, lang: "tr" })
    expect(xml).toContain("<link>https://shop.test/blog</link>")
    expect(xml).not.toContain("<item>")
    expect(xml.trim().endsWith("</rss>")).toBe(true)
  })
})

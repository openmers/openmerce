import type { ShopClient } from "./api"
import { renderMarkdown } from "./markdown"
import { buildPath } from "./routes"

type Post = Awaited<ReturnType<ShopClient["catalog"]["post"]>>
type PostListItem = Awaited<ReturnType<ShopClient["catalog"]["posts"]>>["items"][number]
type PostTag = Awaited<ReturnType<ShopClient["catalog"]["postTag"]>>

// Blog presentation models (01-storefront): a theme sees resolved links and rendered HTML.

export type PostTagLinkModel = { name: string; href: string }
export type PostCoverModel = { url: string; alt: string }
export type PostCardModel = {
  title: string
  excerpt: string | null
  href: string
  publishedAt: number
  tags: PostTagLinkModel[]
  cover: PostCoverModel | null
}

export type PostModel = {
  title: string
  html: string
  cover: PostCoverModel | null
  excerpt: string | null
  seoTitle: string | null
  seoDescription: string | null
  robots: string | null
  authorName: string | null
  publishedAt: number
  updatedAt: number
  tags: PostTagLinkModel[]
  hreflang: { lang: string; slug: string }[]
}

export type PostTagModel = {
  name: string
  hreflang: { lang: string; slug: string }[]
}

function tagLink(
  tag: { name: string; slug: string },
  lang: string,
  defaultLang: string,
): PostTagLinkModel {
  return {
    name: tag.name,
    href: buildPath({ lang, section: "blog", tag: tag.slug }, defaultLang),
  }
}

/** `shop.catalog.post` → post page model; the Markdown body is rendered to sanitized HTML. */
export function toPost(post: Post, lang: string, defaultLang: string): PostModel {
  return {
    title: post.title,
    html: renderMarkdown(post.bodyMd),
    cover: post.cover ? { url: post.cover.url, alt: post.cover.alt ?? post.title } : null,
    excerpt: post.excerpt,
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    robots: post.robots,
    authorName: post.authorName,
    publishedAt: post.publishedAt,
    updatedAt: post.updatedAt,
    tags: post.tags.map((tag) => tagLink(tag, lang, defaultLang)),
    hreflang: post.alternates,
  }
}

/** `shop.catalog.posts` item → list card with a language-aware href. */
export function toPostCard(item: PostListItem, lang: string, defaultLang: string): PostCardModel {
  return {
    title: item.title,
    excerpt: item.excerpt,
    href: buildPath({ lang, section: "blog", slug: item.slug }, defaultLang),
    publishedAt: item.publishedAt,
    tags: item.tags.map((tag) => tagLink(tag, lang, defaultLang)),
    cover: item.cover ? { url: item.cover.url, alt: item.cover.alt ?? item.title } : null,
  }
}

/** `shop.catalog.postTag` → tag heading model. */
export function toPostTag(tag: PostTag): PostTagModel {
  return { name: tag.name, hreflang: tag.alternates }
}

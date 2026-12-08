import { oc } from "@orpc/contract"
import { openapi } from "@orpc/openapi"
import { z } from "zod"

// Storefront blog (02-katalog §4): published, dated posts and their tags, per channel + language.

const slug = z.string().min(1).max(200)
const alternateSchema = z.object({ lang: z.string(), slug: z.string() })

export const shopPostTag = z.object({ name: z.string(), slug: z.string() })

export const shopPost = z.object({
  publicId: z.string(),
  title: z.string(),
  excerpt: z.string().nullable(),
  bodyMd: z.string(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  robots: z.string().nullable(),
  slug: z.string(),
  authorName: z.string().nullable(),
  publishedAt: z.number().int(),
  updatedAt: z.number().int(),
  tags: z.array(shopPostTag),
  alternates: z.array(alternateSchema),
})

export const shopPostListItem = z.object({
  title: z.string(),
  excerpt: z.string().nullable(),
  slug: z.string(),
  publishedAt: z.number().int(),
  tags: z.array(shopPostTag),
})

export const shopPostPage = z.object({
  items: z.array(shopPostListItem),
  nextCursor: z.string().nullable(),
})

export const shopPostTagDetail = z.object({
  publicId: z.string(),
  name: z.string(),
  slug: z.string(),
  alternates: z.array(alternateSchema),
})

const cursor = z.string().max(512).optional()
const limit = z.number().int().min(1).max(100).optional()

export const shopBlog = {
  /** One published post; unknown slug 404. */
  post: oc
    .meta(openapi({ method: "GET", path: "/catalog/post" }))
    .input(z.object({ slug }))
    .output(shopPost),
  /** Newest published posts, optionally filtered by tag slug. */
  posts: oc
    .meta(openapi({ method: "GET", path: "/catalog/posts" }))
    .input(z.object({ tag: z.string().max(200).optional(), cursor, limit }))
    .output(shopPostPage),
  /** Tag heading (name + alternates) for a tag with published posts; unknown 404. */
  postTag: oc
    .meta(openapi({ method: "GET", path: "/catalog/post-tag" }))
    .input(z.object({ slug }))
    .output(shopPostTagDetail),
}

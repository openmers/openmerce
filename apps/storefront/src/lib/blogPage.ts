import { RpcError } from "@openmers/contract/client"
import type { ShopClient } from "./api"
import { type PostCardModel, type PostModel, toPost, toPostCard, toPostTag } from "./presentBlog"
import { type Alternate, buildPath } from "./routes"

type Info = { defaultLang: string; langs: string[] }
type BlogPath = { lang: string; section: "blog"; slug?: string; tag?: string }

export type BlogResult =
  | {
      view: "blog" | "blogTag" | "post"
      post?: PostModel
      postCards?: PostCardModel[]
      tagHeading?: string
      title: string
      description: string
      alternates: Alternate[]
      canonicalPath?: string
      nextPagePath?: string
    }
  | { redirect: string }

function notFound(error: unknown): null {
  if (error instanceof RpcError && error.code === "NOT_FOUND") return null
  throw error
}

const sameLang = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Loads the blog index, a tag listing or one post; null keeps the 404/redirect lookup path. */
export async function loadBlog(
  api: ShopClient,
  parsed: BlogPath,
  info: Info,
  canonicalPath: string | undefined,
  page: string | undefined,
): Promise<BlogResult | null> {
  const { lang } = parsed
  if (parsed.tag) {
    const tagData = await api.catalog.postTag({ slug: parsed.tag }).then((res) => res, notFound)
    if (!tagData) {
      const resolved = await api.catalog
        .resolveSlug({ slug: parsed.tag, kind: "postTag" })
        .catch(() => null)
      if (resolved && resolved.slug !== parsed.tag) {
        return {
          redirect: buildPath({ lang, section: "blog", tag: resolved.slug }, info.defaultLang),
        }
      }
      return null
    }
    const model = toPostTag(tagData)
    const list = await api.catalog.posts({ tag: parsed.tag, cursor: page, limit: 24 })
    const alternates = model.hreflang.map((h) => ({
      lang: h.lang,
      path: buildPath({ lang: h.lang, section: "blog", tag: h.slug }, info.defaultLang),
    }))
    if (canonicalPath && !alternates.some((a) => sameLang(a.lang, lang))) {
      alternates.push({ lang, path: canonicalPath })
    }
    const basePath = canonicalPath
    const nextPagePath = list.nextCursor
      ? `${basePath}?page=${encodeURIComponent(list.nextCursor)}`
      : undefined
    return {
      view: "blogTag",
      postCards: list.items.map((item) => toPostCard(item, lang, info.defaultLang)),
      tagHeading: model.name,
      title: model.name,
      description: model.name,
      alternates,
      canonicalPath: page && basePath ? `${basePath}?page=${encodeURIComponent(page)}` : basePath,
      nextPagePath,
    }
  }

  if (parsed.slug) {
    const data = await api.catalog.post({ slug: parsed.slug }).then((res) => res, notFound)
    if (!data) {
      const resolved = await api.catalog
        .resolveSlug({ slug: parsed.slug, kind: "post" })
        .catch(() => null)
      if (resolved && resolved.slug !== parsed.slug) {
        return {
          redirect: buildPath({ lang, section: "blog", slug: resolved.slug }, info.defaultLang),
        }
      }
      return null
    }
    const model = toPost(data, lang, info.defaultLang)
    const alternates = model.hreflang.map((h) => ({
      lang: h.lang,
      path: buildPath({ lang: h.lang, section: "blog", slug: h.slug }, info.defaultLang),
    }))
    if (canonicalPath && !alternates.some((a) => sameLang(a.lang, lang))) {
      alternates.push({ lang, path: canonicalPath })
    }
    return {
      view: "post",
      post: model,
      title: model.seoTitle?.trim() || model.title,
      description: model.seoDescription?.trim() || model.excerpt || model.title,
      alternates,
      canonicalPath,
    }
  }

  const list = await api.catalog.posts({ cursor: page, limit: 24 })
  const alternates = info.langs.map((l) => ({
    lang: l,
    path: buildPath({ lang: l, section: "blog" }, info.defaultLang),
  }))
  const basePath = canonicalPath
  return {
    view: "blog",
    postCards: list.items.map((item) => toPostCard(item, lang, info.defaultLang)),
    title: "Blog",
    description: "Blog",
    alternates,
    canonicalPath: page && basePath ? `${basePath}?page=${encodeURIComponent(page)}` : basePath,
    nextPagePath: list.nextCursor
      ? `${basePath}?page=${encodeURIComponent(list.nextCursor)}`
      : undefined,
  }
}

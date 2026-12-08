import { type contract, postCreateInputSchema, postUpdateInputSchema } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type PostListItem = Awaited<ReturnType<Client["admin"]["posts"]["list"]>>["items"][number]
export type PostDetail = Awaited<ReturnType<Client["admin"]["posts"]["get"]>>
export type PostCreateInput = Parameters<Client["admin"]["posts"]["create"]>[0]
export type PostUpdateInput = Parameters<Client["admin"]["posts"]["update"]>[0]
export type PostStatus = "draft" | "published"

export type PostTranslationValues = {
  lang: string
  title: string
  slug: string
  excerpt: string
  bodyMd: string
  seoTitle: string
  seoDescription: string
}

export type PostFormValues = {
  translations: PostTranslationValues[]
  status: PostStatus
  publishedAt: string
  authorName: string
  robots: string
}

export type PostField = "translations" | "status" | "publishedAt" | "authorName" | "robots"
export type PostErrors = Partial<Record<PostField | "form", string>>

/** A stored set plus every offered language, existing languages first and never dropped. */
export function mergeLangs(
  existing: readonly { lang: string }[],
  languages: readonly string[],
): string[] {
  const seen = new Set<string>()
  const merged: string[] = []
  for (const lang of [...existing.map((item) => item.lang), ...languages]) {
    const value = lang.trim()
    if (value === "" || seen.has(value)) continue
    seen.add(value)
    merged.push(value)
  }
  return merged
}

export function emptyPost(languages: readonly string[]): PostFormValues {
  const langs = languages.length > 0 ? languages : ["en"]
  return {
    translations: langs.map((lang) => ({
      lang,
      title: "",
      slug: "",
      excerpt: "",
      bodyMd: "",
      seoTitle: "",
      seoDescription: "",
    })),
    status: "draft",
    publishedAt: "",
    authorName: "",
    robots: "",
  }
}

/** `YYYY-MM-DD` for a date input; empty for an unset date. */
export function dateInput(ms: number | null): string {
  return ms === null ? "" : new Date(ms).toISOString().slice(0, 10)
}

function dateMs(value: string): number | null {
  const trimmed = value.trim()
  if (trimmed === "") return null
  const parsed = Date.parse(trimmed)
  return Number.isNaN(parsed) ? null : parsed
}

export function toPostValues(detail: PostDetail, languages: readonly string[]): PostFormValues {
  const byLang = new Map(detail.translations.map((item) => [item.lang, item]))
  return {
    translations: mergeLangs(detail.translations, languages).map((lang) => {
      const stored = byLang.get(lang)
      return {
        lang,
        title: stored?.title ?? "",
        slug: stored?.slug ?? "",
        excerpt: stored?.excerpt ?? "",
        bodyMd: stored?.bodyMd ?? "",
        seoTitle: stored?.seoTitle ?? "",
        seoDescription: stored?.seoDescription ?? "",
      }
    }),
    status: detail.status,
    publishedAt: dateInput(detail.publishedAt),
    authorName: detail.authorName ?? "",
    robots: detail.robots ?? "",
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value)

function translations(values: PostFormValues) {
  return values.translations.map((item) => ({
    lang: item.lang.trim(),
    title: item.title.trim(),
    slug: item.slug.trim() === "" ? undefined : item.slug.trim(),
    excerpt: orNull(item.excerpt),
    bodyMd: item.bodyMd,
    seoTitle: orNull(item.seoTitle),
    seoDescription: orNull(item.seoDescription),
  }))
}

function collect(issues: { message: string }[]): PostErrors {
  const errors: PostErrors = {}
  for (const issue of issues) errors.form ??= issue.message
  return errors
}

/** Mirrors the contract rules; the client and server cannot drift. */
export function buildPostCreate(values: PostFormValues): {
  input: PostCreateInput
  errors: PostErrors
} {
  const input = {
    status: values.status,
    publishedAt: dateMs(values.publishedAt) ?? undefined,
    authorName: orNull(values.authorName),
    robots: orNull(values.robots),
    translations: translations(values),
  }
  const result = postCreateInputSchema.safeParse(input)
  return { input, errors: result.success ? {} : collect(result.error.issues) }
}

export function buildPostUpdate(
  base: PostDetail,
  values: PostFormValues,
): { input: PostUpdateInput; errors: PostErrors } {
  const input = {
    publicId: base.publicId,
    version: base.version,
    translations: translations(values),
    patch: {
      status: values.status,
      publishedAt: dateMs(values.publishedAt),
      authorName: orNull(values.authorName),
      robots: orNull(values.robots),
    },
  }
  const result = postUpdateInputSchema.safeParse(input)
  return { input, errors: result.success ? {} : collect(result.error.issues) }
}

/** Unique channel languages exposed by `admin.channels.list` (each channel's default language). */
export function channelLanguages(
  channels: readonly { defaultLang: string }[] | undefined,
): string[] {
  if (!channels) return []
  const seen = new Set<string>()
  for (const channel of channels) {
    const lang = channel.defaultLang.trim()
    if (lang !== "") seen.add(lang)
  }
  return [...seen]
}

import {
  type ContractClient,
  type contract,
  postCreateInputSchema,
  postUpdateInputSchema,
} from "@openmers/contract"

type Client = ContractClient<typeof contract>
export type PostListItem = Awaited<ReturnType<Client["admin"]["posts"]["list"]>>["items"][number]
export type CoverMediaOption = { publicId: string; url: string }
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
  /** Cover media `public_id`; empty means no cover. */
  coverMediaId: string
}

export type PostField =
  | "translations"
  | "status"
  | "publishedAt"
  | "authorName"
  | "robots"
  | "coverMediaId"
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

/** Public images of the library plus the stored cover, so a cover older than the page is kept. */
export function coverMediaOptions(
  items: readonly { id: string; mime: string | null; image: { url: string } | null }[],
  current?: CoverMediaOption | null,
): CoverMediaOption[] {
  const options = new Map<string, CoverMediaOption>()
  if (current) options.set(current.publicId, current)
  for (const item of items) {
    if (!item.image || !(item.mime ?? "").startsWith("image/")) continue
    options.set(item.id, { publicId: item.id, url: item.image.url })
  }
  return [...options.values()]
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
    coverMediaId: "",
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
    coverMediaId: detail.coverMediaId ?? "",
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value)

/** Empty selection means no cover; a chosen media `public_id` is sent as-is. */
const coverOrNull = (value: string) => (value.trim() === "" ? null : value.trim())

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
    coverMediaId: coverOrNull(values.coverMediaId),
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
      coverMediaId: coverOrNull(values.coverMediaId),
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

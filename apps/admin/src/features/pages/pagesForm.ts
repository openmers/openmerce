import { type contract, pageCreateInputSchema, pageUpdateInputSchema } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type PageListItem = Awaited<ReturnType<Client["admin"]["pages"]["list"]>>["items"][number]
export type PageDetail = Awaited<ReturnType<Client["admin"]["pages"]["get"]>>
export type PageCreateInput = Parameters<Client["admin"]["pages"]["create"]>[0]
export type PageUpdateInput = Parameters<Client["admin"]["pages"]["update"]>[0]
export type PageStatus = "draft" | "published"

export type PageTranslationValues = {
  lang: string
  title: string
  slug: string
  bodyMd: string
  seoTitle: string
  seoDescription: string
}

export type PageFormValues = {
  translations: PageTranslationValues[]
  status: PageStatus
  robots: string
}

export type PageField = "translations" | "status" | "robots"
export type PageErrors = Partial<Record<PageField | "form", string>>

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

export function emptyPage(languages: readonly string[]): PageFormValues {
  const langs = languages.length > 0 ? languages : ["en"]
  return {
    translations: langs.map((lang) => ({
      lang,
      title: "",
      slug: "",
      bodyMd: "",
      seoTitle: "",
      seoDescription: "",
    })),
    status: "draft",
    robots: "",
  }
}

export function toPageValues(detail: PageDetail, languages: readonly string[]): PageFormValues {
  const byLang = new Map(detail.translations.map((item) => [item.lang, item]))
  return {
    translations: mergeLangs(detail.translations, languages).map((lang) => {
      const stored = byLang.get(lang)
      return {
        lang,
        title: stored?.title ?? "",
        slug: stored?.slug ?? "",
        bodyMd: stored?.bodyMd ?? "",
        seoTitle: stored?.seoTitle ?? "",
        seoDescription: stored?.seoDescription ?? "",
      }
    }),
    status: detail.status,
    robots: detail.robots ?? "",
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value)

function translations(values: PageFormValues) {
  return values.translations.map((item) => ({
    lang: item.lang.trim(),
    title: item.title.trim(),
    slug: item.slug.trim() === "" ? undefined : item.slug.trim(),
    bodyMd: item.bodyMd,
    seoTitle: orNull(item.seoTitle),
    seoDescription: orNull(item.seoDescription),
  }))
}

function collect(issues: { path: PropertyKey[]; message: string }[]): PageErrors {
  const errors: PageErrors = {}
  for (const issue of issues) errors.form ??= issue.message
  return errors
}

/** Mirrors the contract rules; the client and server cannot drift. */
export function buildPageCreate(values: PageFormValues): {
  input: PageCreateInput
  errors: PageErrors
} {
  const input = {
    status: values.status,
    robots: orNull(values.robots),
    translations: translations(values),
  }
  const result = pageCreateInputSchema.safeParse(input)
  return { input, errors: result.success ? {} : collect(result.error.issues) }
}

export function buildPageUpdate(
  base: PageDetail,
  values: PageFormValues,
): { input: PageUpdateInput; errors: PageErrors } {
  const input = {
    publicId: base.publicId,
    version: base.version,
    translations: translations(values),
    patch: { status: values.status, robots: orNull(values.robots) },
  }
  const result = pageUpdateInputSchema.safeParse(input)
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

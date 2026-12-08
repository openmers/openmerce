import {
  type contract,
  postTagCreateInputSchema,
  postTagUpdateInputSchema,
} from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type PostTagListItem = Awaited<
  ReturnType<Client["admin"]["postTags"]["list"]>
>["items"][number]
export type PostTagDetail = Awaited<ReturnType<Client["admin"]["postTags"]["get"]>>
export type PostTagCreateInput = Parameters<Client["admin"]["postTags"]["create"]>[0]
export type PostTagUpdateInput = Parameters<Client["admin"]["postTags"]["update"]>[0]

export type TagTranslationValues = { lang: string; name: string; slug: string }
export type TagFormValues = { translations: TagTranslationValues[] }
export type TagErrors = Partial<Record<"translations" | "form", string>>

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

export function emptyTag(languages: readonly string[]): TagFormValues {
  const langs = languages.length > 0 ? languages : ["en"]
  return { translations: langs.map((lang) => ({ lang, name: "", slug: "" })) }
}

export function toTagValues(detail: PostTagDetail, languages: readonly string[]): TagFormValues {
  const byLang = new Map(detail.translations.map((item) => [item.lang, item]))
  return {
    translations: mergeLangs(detail.translations, languages).map((lang) => {
      const stored = byLang.get(lang)
      return { lang, name: stored?.name ?? "", slug: stored?.slug ?? "" }
    }),
  }
}

function translations(values: TagFormValues) {
  return values.translations.map((item) => ({
    lang: item.lang.trim(),
    name: item.name.trim(),
    slug: item.slug.trim() === "" ? undefined : item.slug.trim(),
  }))
}

function collect(issues: { message: string }[]): TagErrors {
  const errors: TagErrors = {}
  for (const issue of issues) errors.form ??= issue.message
  return errors
}

export function buildTagCreate(values: TagFormValues): {
  input: PostTagCreateInput
  errors: TagErrors
} {
  const input = { translations: translations(values) }
  const result = postTagCreateInputSchema.safeParse(input)
  return { input, errors: result.success ? {} : collect(result.error.issues) }
}

export function buildTagUpdate(
  base: PostTagDetail,
  values: TagFormValues,
): { input: PostTagUpdateInput; errors: TagErrors } {
  const input = {
    publicId: base.publicId,
    version: base.version,
    translations: translations(values),
  }
  const result = postTagUpdateInputSchema.safeParse(input)
  return { input, errors: result.success ? {} : collect(result.error.issues) }
}

import {
  collectionCreateInputSchema,
  collectionUpdateInputSchema,
  type contract,
} from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type CollectionListItem = Awaited<
  ReturnType<Client["admin"]["collections"]["list"]>
>["items"][number]
export type CollectionDetail = Awaited<ReturnType<Client["admin"]["collections"]["get"]>>
export type CollectionCreateInput = Parameters<Client["admin"]["collections"]["create"]>[0]
export type CollectionUpdateInput = Parameters<Client["admin"]["collections"]["update"]>[0]

export type CollectionTranslationValues = {
  lang: string
  name: string
  slug: string
  description: string
  seoTitle: string
  seoDescription: string
}

export type CollectionFormValues = {
  translations: CollectionTranslationValues[]
  parentId: string
  position: string
}

export type CollectionField = "translations" | "parentId" | "position"
export type CollectionErrors = Partial<Record<CollectionField | "form", string>>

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

export function emptyCollection(languages: readonly string[]): CollectionFormValues {
  const langs = languages.length > 0 ? languages : ["en"]
  return {
    translations: langs.map((lang) => ({
      lang,
      name: "",
      slug: "",
      description: "",
      seoTitle: "",
      seoDescription: "",
    })),
    parentId: "",
    position: "",
  }
}

export function toCollectionValues(
  detail: CollectionDetail,
  languages: readonly string[],
): CollectionFormValues {
  const byLang = new Map(detail.translations.map((item) => [item.lang, item]))
  return {
    translations: mergeLangs(detail.translations, languages).map((lang) => {
      const stored = byLang.get(lang)
      return {
        lang,
        name: stored?.name ?? "",
        slug: stored?.slug ?? "",
        description: stored?.description ?? "",
        seoTitle: stored?.seoTitle ?? "",
        seoDescription: stored?.seoDescription ?? "",
      }
    }),
    parentId: detail.parentId ?? "",
    position: String(detail.position),
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value)

function translations(values: CollectionFormValues) {
  return values.translations.map((item) => ({
    lang: item.lang.trim(),
    name: item.name.trim(),
    slug: item.slug.trim() === "" ? undefined : item.slug.trim(),
    description: orNull(item.description),
    seoTitle: orNull(item.seoTitle),
    seoDescription: orNull(item.seoDescription),
  }))
}

function position(values: CollectionFormValues): number | undefined {
  if (values.position.trim() === "") return undefined
  const parsed = Number(values.position)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function collect(issues: { path: PropertyKey[]; message: string }[]): CollectionErrors {
  const errors: CollectionErrors = {}
  for (const issue of issues) errors.form ??= issue.message
  return errors
}

/** Mirrors the contract rules; the client and server cannot drift. */
export function buildCollectionCreate(values: CollectionFormValues): {
  input: CollectionCreateInput
  errors: CollectionErrors
} {
  const input = {
    parentId: values.parentId === "" ? null : values.parentId,
    position: position(values),
    translations: translations(values),
  }
  const result = collectionCreateInputSchema.safeParse(input)
  return { input, errors: result.success ? {} : collect(result.error.issues) }
}

export function buildCollectionUpdate(
  base: CollectionDetail,
  values: CollectionFormValues,
): { input: CollectionUpdateInput; errors: CollectionErrors } {
  const input = {
    publicId: base.publicId,
    version: base.version,
    translations: translations(values),
    patch: {},
  }
  const result = collectionUpdateInputSchema.safeParse(input)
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

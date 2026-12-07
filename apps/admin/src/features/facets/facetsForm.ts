import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type FacetListItem = Awaited<ReturnType<Client["admin"]["facets"]["list"]>>["items"][number]
export type FacetDetail = Awaited<ReturnType<Client["admin"]["facets"]["get"]>>
export type FacetValueDetail = FacetDetail["values"][number]
export type FacetCreateInput = Parameters<Client["admin"]["facets"]["create"]>[0]
export type FacetUpdateInput = Parameters<Client["admin"]["facets"]["update"]>[0]
export type FacetValueCreateInput = Parameters<Client["admin"]["facets"]["values"]["create"]>[0]
export type FacetValueUpdateInput = Parameters<Client["admin"]["facets"]["values"]["update"]>[0]

export type FacetTranslation = { lang: string; name: string }

export type FacetFormValues = {
  code: string
  private: boolean
  translations: FacetTranslation[]
}

export type FacetValueFormValues = {
  code: string
  translations: FacetTranslation[]
}

export type FacetField = "code" | "translations"
export type FacetErrors = Partial<Record<FacetField | "form", string>>

/** A stored translation set plus every offered language, existing languages first and never dropped. */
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

export function emptyFacet(languages: readonly string[]): FacetFormValues {
  return {
    code: "",
    private: false,
    translations: languages.map((lang) => ({ lang, name: "" })),
  }
}

export function emptyFacetValue(languages: readonly string[]): FacetValueFormValues {
  return {
    code: "",
    translations: languages.map((lang) => ({ lang, name: "" })),
  }
}

export function toFacetValues(facet: FacetDetail, languages: readonly string[]): FacetFormValues {
  const names = new Map(facet.translations.map((item) => [item.lang, item.name]))
  const merged = mergeLangs(facet.translations, languages)
  return {
    code: facet.code,
    private: facet.private,
    translations: merged.map((lang) => ({ lang, name: names.get(lang) ?? "" })),
  }
}

export function toFacetValueValues(
  value: FacetValueDetail,
  languages: readonly string[],
): FacetValueFormValues {
  const names = new Map(value.translations.map((item) => [item.lang, item.name]))
  const merged = mergeLangs(value.translations, languages)
  return {
    code: value.code,
    translations: merged.map((lang) => ({ lang, name: names.get(lang) ?? "" })),
  }
}

/** Trimmed translations; empty names are left in so validation can point at the language. */
function translations(values: { translations: FacetTranslation[] }): FacetTranslation[] {
  return values.translations.map((item) => ({ lang: item.lang.trim(), name: item.name.trim() }))
}

/** Code and translation rules mirrored from the contract; an empty input is never a value. */
function validate(
  code: string,
  items: FacetTranslation[],
  errors: FacetErrors,
): FacetTranslation[] {
  const trimmed = code.trim()
  if (trimmed === "") errors.code = "Code is required."
  else if (trimmed.length > 64) errors.code = "Code must be at most 64 characters."
  if (items.length === 0) {
    errors.translations = "At least one language is required."
    return items
  }
  const missing = items.filter((item) => item.name === "").map((item) => item.lang)
  if (missing.length > 0) {
    errors.translations = `Name is required for: ${missing.join(", ")}.`
  } else if (items.some((item) => item.name.length > 200)) {
    errors.translations = "Names must be at most 200 characters."
  }
  return items
}

export function buildFacetCreate(values: FacetFormValues): {
  input: FacetCreateInput
  errors: FacetErrors
} {
  const errors: FacetErrors = {}
  const items = validate(values.code, translations(values), errors)
  return {
    input: { code: values.code.trim(), private: values.private, translations: items },
    errors,
  }
}

/** `translations` is a full replacement: every stored language is sent back on every save. */
export function buildFacetUpdate(
  base: FacetDetail,
  values: FacetFormValues,
): { input: FacetUpdateInput; errors: FacetErrors } {
  const errors: FacetErrors = {}
  const items = validate(values.code, translations(values), errors)
  return {
    input: {
      code: base.code,
      patch: { code: values.code.trim(), private: values.private, translations: items },
    },
    errors,
  }
}

export function buildFacetValueCreate(
  facetCode: string,
  values: FacetValueFormValues,
): { input: FacetValueCreateInput; errors: FacetErrors } {
  const errors: FacetErrors = {}
  const items = validate(values.code, translations(values), errors)
  return {
    input: { facetCode, code: values.code.trim(), translations: items },
    errors,
  }
}

/** `translations` is a full replacement: every stored language is sent back on every save. */
export function buildFacetValueUpdate(
  facetCode: string,
  base: FacetValueDetail,
  values: FacetValueFormValues,
): { input: FacetValueUpdateInput; errors: FacetErrors } {
  const errors: FacetErrors = {}
  const items = validate(values.code, translations(values), errors)
  return {
    input: {
      facetCode,
      code: base.code,
      patch: { code: values.code.trim(), translations: items },
    },
    errors,
  }
}

/** A product-level `(facetCode, code)` reference. */
export type FacetValueRef = { facetCode: string; code: string }

/** Order-insensitive comparison so an untouched set is not re-sent. */
export function sameFacetValues(left: FacetValueRef[], right: FacetValueRef[]): boolean {
  if (left.length !== right.length) return false
  const keys = new Set(left.map((item) => `${item.facetCode}\u0000${item.code}`))
  return right.every((item) => keys.has(`${item.facetCode}\u0000${item.code}`))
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

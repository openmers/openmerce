import {
  type ContractClient,
  type contract,
  productCreateInputSchema,
  productUpdateInputSchema,
} from "@openmers/contract"
import { type FacetValueRef, sameFacetValues } from "../facets/facetsForm"
import {
  type PersonalizationValues,
  personalizationChanged,
  toPersonalizationPatch,
} from "./personalizationForm"

type Client = ContractClient<typeof contract>
export type ProductDetail = Awaited<ReturnType<Client["admin"]["products"]["get"]>>
export type CreateInput = Parameters<Client["admin"]["products"]["create"]>[0]
export type UpdateInput = Parameters<Client["admin"]["products"]["update"]>[0]
export type ProductStatus = ProductDetail["status"]

export const statusLabel: Record<ProductStatus, string> = {
  draft: "Draft",
  active: "Active",
  archived: "Archived",
}
export const statusColor = { draft: "grey", active: "green", archived: "orange" } as const

export type ProductFormValues = {
  lang: string
  name: string
  slug: string
  description: string
  seoTitle: string
  seoDescription: string
  robots: string
  status: ProductStatus
  /** Create only: the first variant (a product needs at least one). */
  sku: string
  taxCategoryCode: string
}
export type ProductField = keyof ProductFormValues
export type FieldErrors = Partial<Record<ProductField | "form" | "personalization", string>>

export const emptyProduct: ProductFormValues = {
  lang: "en",
  name: "",
  slug: "",
  description: "",
  seoTitle: "",
  seoDescription: "",
  robots: "",
  status: "draft",
  sku: "",
  taxCategoryCode: "standard",
}

// shortcut: the form edits the first translation only; other languages are sent back unchanged. Upgrade with admin i18n.
export function toValues(product: ProductDetail): ProductFormValues {
  const t = product.translations[0]
  return {
    ...emptyProduct,
    lang: t?.lang ?? emptyProduct.lang,
    name: t?.name ?? "",
    slug: t?.slug ?? "",
    description: t?.description ?? "",
    seoTitle: t?.seoTitle ?? "",
    seoDescription: t?.seoDescription ?? "",
    robots: product.robots ?? "",
    status: product.status,
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value)

function translation(values: ProductFormValues) {
  return {
    lang: values.lang,
    name: values.name,
    slug: values.slug,
    description: orNull(values.description),
    seoTitle: orNull(values.seoTitle),
    seoDescription: orNull(values.seoDescription),
  }
}

/** `facetValues` is sent only when the product-level selection differs from the loaded product. */
export function toUpdateInput(
  base: ProductDetail,
  values: ProductFormValues,
  facetValues?: FacetValueRef[],
  personalization?: PersonalizationValues,
): UpdateInput {
  const input: UpdateInput = {
    publicId: base.publicId,
    version: base.version,
    translations: [translation(values), ...base.translations.slice(1)],
    patch: { robots: orNull(values.robots), status: values.status },
  }
  if (facetValues && !sameFacetValues(facetValues, base.facetValues)) {
    input.facetValues = facetValues
  }
  if (personalization && personalizationChanged(personalization, base.personalization)) {
    input.patch.personalization = toPersonalizationPatch(
      personalization,
      base.personalization,
      values.lang,
    )
  }
  return input
}

export function toCreateInput(values: ProductFormValues): CreateInput {
  return {
    translations: [translation(values)],
    variants: [{ sku: values.sku, taxCategoryCode: values.taxCategoryCode }],
    robots: orNull(values.robots),
    status: values.status,
  }
}

const fieldNames = new Set<string>(Object.keys(emptyProduct))

/** Zod issues → one message per form field; the issue path ends with the field name. */
function collect(issues: { path: PropertyKey[]; message: string }[]): FieldErrors {
  const errors: FieldErrors = {}
  for (const issue of issues) {
    const last = issue.path.at(-1)
    const key = typeof last === "string" && fieldNames.has(last) ? (last as ProductField) : "form"
    errors[key] ??= issue.message
  }
  return errors
}

/** Validates with the contract's own input schema, so client and server rules cannot drift. */
export function validate(
  input: CreateInput | UpdateInput,
  mode: "create" | "edit",
  personalizationMessage?: string | null,
): FieldErrors {
  const schema = mode === "create" ? productCreateInputSchema : productUpdateInputSchema
  const result = schema.safeParse(input)
  const errors = result.success ? {} : collect(result.error.issues)
  if (personalizationMessage) errors.personalization = personalizationMessage
  return errors
}

/** Fields whose server value differs from the user's, for the version-conflict view. */
export function diffFields(mine: ProductFormValues, server: ProductFormValues): ProductField[] {
  return (Object.keys(mine) as ProductField[]).filter((key) => mine[key] !== server[key])
}

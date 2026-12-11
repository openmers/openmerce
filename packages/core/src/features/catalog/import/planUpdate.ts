import { products, productTranslations, productVariants } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { loadProductFacetValueRefs } from "../products/facetValues"
import { resolveUpdateTranslations } from "../products/resolveSlug"
import type {
  CatalogCtx,
  CreateProductInput,
  FacetValueInput,
  ProductPatch,
  ProductStatus,
  ProductTranslationInput,
} from "../products/types"
import { PRODUCT_PATCH_FIELDS } from "../products/updateProduct"

// Shared by the upsert write and its preview: what an entry would change on a found product.

type LoadedProduct = {
  id: number
  publicId: string
  version: number
  status: ProductStatus
  robots: string | null
  personalization: Record<string, unknown> | null
  withdrawalExemptKind: string | null
  customFields: Record<string, unknown> | null
  metadata: Record<string, unknown> | null
  privateMetadata: Record<string, unknown> | null
}

type LoadedTranslation = ProductTranslationInput & {
  lang: string
  name: string
  slug: string
}

const LOADED_FIELDS = {
  id: products.id,
  publicId: products.publicId,
  version: products.version,
  status: products.status,
  robots: products.robots,
  personalization: products.personalization,
  withdrawalExemptKind: products.withdrawalExemptKind,
  customFields: products.customFields,
  metadata: products.metadata,
  privateMetadata: products.privateMetadata,
}

/** Defined patch fields only; an absent field is left untouched (patch semantics, same as `updateProduct`). */
function patchOf(entry: CreateProductInput): ProductPatch {
  const patch: ProductPatch = {}
  const target = patch as Record<string, unknown>
  for (const field of PRODUCT_PATCH_FIELDS) {
    const value = entry[field]
    if (value !== undefined) target[field] = value
  }
  return patch
}

export async function findBySku(ctx: CatalogCtx, sku: string): Promise<LoadedProduct | undefined> {
  const rows = await ctx.platform.db
    .select(LOADED_FIELDS)
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      and(
        eq(productVariants.sku, sku),
        isNull(productVariants.deletedAt),
        isNull(products.deletedAt),
      ),
    )
    .limit(1)
  return rows[0]
}

/** Translations written by the single-product path; channel-scoped overrides stay outside the import. */
async function loadTranslations(ctx: CatalogCtx, productId: number): Promise<LoadedTranslation[]> {
  return ctx.platform.db
    .select({
      lang: productTranslations.lang,
      name: productTranslations.name,
      slug: productTranslations.slug,
      description: productTranslations.description,
      seoTitle: productTranslations.seoTitle,
      seoDescription: productTranslations.seoDescription,
    })
    .from(productTranslations)
    .where(and(eq(productTranslations.productId, productId), isNull(productTranslations.channelId)))
}

/** Facet value pairs in a stable order so a different row order is not a content change. */
function canonicalFacetValues(list: readonly FacetValueInput[]): FacetValueInput[] {
  return list
    .map((ref) => ({ facetCode: ref.facetCode.trim(), code: ref.code.trim() }))
    .sort((a, b) => a.facetCode.localeCompare(b.facetCode) || a.code.localeCompare(b.code))
}

/** Sorted by language so a different row order is not a content change. */
function canonicalTranslations(list: readonly LoadedTranslation[]) {
  return [...list]
    .map((translation) => ({
      lang: translation.lang,
      name: translation.name,
      slug: translation.slug,
      description: translation.description ?? null,
      seoTitle: translation.seoTitle ?? null,
      seoDescription: translation.seoDescription ?? null,
    }))
    .sort((a, b) => a.lang.localeCompare(b.lang))
}

/** Sorted object keys, recursively: the same content hashes the same whatever the key order. */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .map((key) => [key, canonicalize(source[key])]),
    )
  }
  return value
}

/** SHA-256 hex over canonical JSON (Web Crypto: same on Workers and Node). */
async function digest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(canonicalize(value)))
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/**
 * The stored row carries no content hash written by the single-product path (`products.content_hash`
 * is only filled by a future importer), so both sides are hashed from the loaded product's own
 * fields: identical content produces identical digests, no new table or column is needed.
 */
async function isUnchanged(
  entry: CreateProductInput,
  patch: ProductPatch,
  row: LoadedProduct,
  translations: readonly LoadedTranslation[],
  resolvedTranslations: readonly LoadedTranslation[],
  currentFacetValues: readonly FacetValueInput[],
): Promise<boolean> {
  const fields = PRODUCT_PATCH_FIELDS.filter((field) => field in patch)
  const facetValues =
    entry.facetValues === undefined ? null : canonicalFacetValues(entry.facetValues)
  const wanted = {
    // Resolved against the stored rows, so a re-import with the same data compares equal.
    translations: canonicalTranslations(resolvedTranslations),
    patch: fields.map((field) => patch[field] ?? null),
    facetValues,
  }
  const current = {
    translations: canonicalTranslations(translations),
    patch: fields.map((field) => row[field] ?? null),
    facetValues: facetValues === null ? null : canonicalFacetValues(currentFacetValues),
  }
  return (await digest(wanted)) === (await digest(current))
}

/**
 * `updateProduct` replaces the whole translation set, so an import entry is laid over the stored rows:
 * other languages and the fields the entry leaves out survive.
 */
function mergeTranslations(
  stored: readonly LoadedTranslation[],
  incoming: readonly ProductTranslationInput[],
): ProductTranslationInput[] {
  const byLang = new Map(stored.map((translation) => [translation.lang, translation]))
  const merged = incoming.map((translation) => ({
    ...byLang.get(translation.lang),
    ...(Object.fromEntries(
      Object.entries(translation).filter(([, value]) => value !== undefined),
    ) as ProductTranslationInput),
  }))
  const sent = new Set(incoming.map((translation) => translation.lang))
  return [...merged, ...stored.filter((translation) => !sent.has(translation.lang))]
}

export async function planUpdate(ctx: CatalogCtx, row: LoadedProduct, entry: CreateProductInput) {
  const patch = patchOf(entry)
  const stored = await loadTranslations(ctx, row.id)
  const translations = (await resolveUpdateTranslations(
    ctx.platform.db,
    mergeTranslations(stored, entry.translations),
    new Map(stored.map((t) => [t.lang, t.slug])),
    row.id,
  )) as LoadedTranslation[]
  const currentFacetValues =
    entry.facetValues === undefined ? [] : await loadProductFacetValueRefs(ctx.platform.db, row.id)
  const unchanged = await isUnchanged(entry, patch, row, stored, translations, currentFacetValues)
  return { patch, translations, unchanged }
}

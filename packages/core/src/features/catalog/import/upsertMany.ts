import { products, productTranslations, productVariants } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { createProduct } from "../products/createProduct"
import { loadProductFacetValueRefs } from "../products/facetValues"
import { resolveUpdateTranslations } from "../products/resolveSlug"
import {
  type CatalogCtx,
  CatalogError,
  type CatalogErrorCode,
  type CreateProductInput,
  type FacetValueInput,
  type ProductPatch,
  type ProductStatus,
  type ProductTranslationInput,
} from "../products/types"
import { PRODUCT_PATCH_FIELDS, updateProduct } from "../products/updateProduct"

// Import path: the same CSV/agent payload can run repeatedly; an identical second run writes nothing.

/** Upper bound for one upsert call (same number as the contract's `BULK_MAX_RECORDS`). */
export const UPSERT_MAX_ENTRIES = 500

/**
 * Natural key: **the SKU of the entry's first variant** (its primary variant).
 *
 * Of the unique keys in the write schema, `products.public_id` is generated (not natural),
 * `product_translations` is unique on `(lang, slug)` only — a product has one slug per language, so
 * there is no single slug column to key on — and `product_variants.sku` is unique globally (partial
 * index over non-deleted rows). The first variant's SKU is therefore the one value that already
 * identifies exactly one product and is always present in the payload.
 *
 * Variants are not part of the upsert write: the single-product update path has no variant
 * replacement, so a found product only gets its translations and patch fields compared and updated.
 */
export type ProductUpsertStatus = "created" | "updated" | "unchanged"

export type ProductUpsertResult =
  | { index: number; ok: true; status: ProductUpsertStatus; publicId: string; version: number }
  | { index: number; ok: false; code: CatalogErrorCode; message: string }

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

async function findBySku(ctx: CatalogCtx, sku: string): Promise<LoadedProduct | undefined> {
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

async function upsertOne(
  ctx: CatalogCtx,
  entry: CreateProductInput,
  mayUpdate?: (publicId: string) => Promise<boolean>,
): Promise<{ status: ProductUpsertStatus; publicId: string; version: number }> {
  const sku = entry.variants[0]?.sku.trim()
  if (!sku) throw new CatalogError("INVALID_INPUT", "en az bir varyant ve SKU gerekli")

  const row = await findBySku(ctx, sku)
  if (!row) return { status: "created", ...(await createProduct(ctx, entry)) }
  // The caller's record-channel check; a product it may not write is reported as missing.
  if (mayUpdate && !(await mayUpdate(row.publicId))) {
    throw new CatalogError("NOT_FOUND", "product not found")
  }

  const patch = patchOf(entry)
  const translations = await loadTranslations(ctx, row.id)
  const storedSlugs = new Map(translations.map((t) => [t.lang, t.slug]))
  const resolved = (await resolveUpdateTranslations(
    ctx.platform.db,
    entry.translations,
    storedSlugs,
    row.id,
  )) as LoadedTranslation[]
  const currentFacetValues =
    entry.facetValues === undefined ? [] : await loadProductFacetValueRefs(ctx.platform.db, row.id)
  if (await isUnchanged(entry, patch, row, translations, resolved, currentFacetValues)) {
    return { status: "unchanged", publicId: row.publicId, version: row.version }
  }
  const written = await updateProduct(ctx, {
    publicId: row.publicId,
    version: row.version,
    translations: resolved,
    facetValues: entry.facetValues,
    patch,
  })
  return { status: "updated", ...written }
}

/**
 * Product upsert by primary variant SKU: missing -> `createProduct`, found and identical -> no write,
 * found and changed -> `updateProduct`. One request, one result per entry (same index order), and a
 * bad entry reports its typed code without aborting the rest of the batch. `mayUpdate` rejects a found
 * product before it is compared or written.
 */
export async function upsertMany(
  ctx: CatalogCtx,
  entries: readonly CreateProductInput[],
  mayUpdate?: (publicId: string) => Promise<boolean>,
): Promise<ProductUpsertResult[]> {
  if (entries.length === 0 || entries.length > UPSERT_MAX_ENTRIES) {
    throw new CatalogError("INVALID_INPUT", `kayıt sayısı 1..${UPSERT_MAX_ENTRIES} olmalı`)
  }
  const results: ProductUpsertResult[] = []
  for (const [index, entry] of entries.entries()) {
    try {
      results.push({ index, ok: true, ...(await upsertOne(ctx, entry, mayUpdate)) })
    } catch (error) {
      if (!(error instanceof CatalogError)) throw error
      results.push({ index, ok: false, code: error.code, message: error.message })
    }
  }
  return results
}

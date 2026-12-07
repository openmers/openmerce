import {
  facets,
  facetValueChannels,
  facetValues,
  productFacetValues,
  products,
  productVariants,
  variantFacetValues,
} from "@openmers/db"
import { and, eq, inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, guardedInsertStatement } from "../../../platform"
import { productIdByPublicId, variantIdByPublicId } from "./statements"
import { CatalogError, type FacetValueInput } from "./types"

// Facet value links are written from the catalog feature. Facets themselves live in the `facets`
// feature; this module only resolves their codes and enforces the channel rule on assignment.

type NormalizedRef = FacetValueInput

/** Trimmed codes with duplicates rejected (a repeated facet/value pair is invalid input). */
function normalizeRefs(refs: readonly FacetValueInput[]): NormalizedRef[] {
  const seen = new Set<string>()
  return refs.map((ref) => {
    const facetCode = ref.facetCode.trim()
    const code = ref.code.trim()
    if (facetCode.length === 0 || code.length === 0) {
      throw new CatalogError("INVALID_INPUT", "facet code and value code cannot be empty")
    }
    const key = `${facetCode}\u0000${code}`
    if (seen.has(key)) {
      throw new CatalogError("INVALID_INPUT", `duplicate facet value: ${facetCode}:${code}`)
    }
    seen.add(key)
    return { facetCode, code }
  })
}

/** Resolves `(facetCode, code)` pairs to internal ids; an unknown pair is invalid input. */
async function resolveRefs(db: Db, refs: readonly FacetValueInput[]): Promise<number[]> {
  const normalized = normalizeRefs(refs)
  if (normalized.length === 0) return []
  const facetCodes = [...new Set(normalized.map((ref) => ref.facetCode))]
  const valueCodes = [...new Set(normalized.map((ref) => ref.code))]
  const rows = await db
    .select({ id: facetValues.id, facetCode: facets.code, code: facetValues.code })
    .from(facetValues)
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(and(inArray(facets.code, facetCodes), inArray(facetValues.code, valueCodes)))
  const byPair = new Map(rows.map((row) => [`${row.facetCode}\u0000${row.code}`, row.id]))
  return normalized.map((ref) => {
    const id = byPair.get(`${ref.facetCode}\u0000${ref.code}`)
    if (id === undefined) {
      throw new CatalogError("INVALID_INPUT", `facet value not found: ${ref.facetCode}:${ref.code}`)
    }
    return id
  })
}

/**
 * Resolves requested values and checks the channel rule: a value not linked to the request channel
 * cannot be newly assigned. A value already attached to the target may be re-sent even if the link
 * was later moved to another channel (`attached` carries those ids).
 */
export async function resolveFacetValueIds(
  db: Db,
  refs: readonly FacetValueInput[],
  channelId: number,
  attached: ReadonlySet<number> = new Set(),
): Promise<number[]> {
  const ids = await resolveRefs(db, refs)
  if (ids.length === 0) return []
  const candidates = ids.filter((id) => !attached.has(id))
  if (candidates.length === 0) return ids
  const links = await db
    .select({ id: facetValueChannels.facetValueId })
    .from(facetValueChannels)
    .where(
      and(
        inArray(facetValueChannels.facetValueId, [...new Set(candidates)]),
        eq(facetValueChannels.channelId, channelId),
      ),
    )
  const linked = new Set(links.map((row) => row.id))
  for (const id of candidates) {
    if (!linked.has(id)) {
      throw new CatalogError("INVALID_INPUT", "facet value is not assigned to this channel")
    }
  }
  return ids
}

/** Facet values currently attached to one product (identity set for the "may be kept" rule). */
export async function productAttachedFacetValueIds(
  db: Db,
  productPublicId: string,
): Promise<Set<number>> {
  const rows = await db
    .select({ id: productFacetValues.facetValueId })
    .from(productFacetValues)
    .innerJoin(products, eq(products.id, productFacetValues.productId))
    .where(eq(products.publicId, productPublicId))
  return new Set(rows.map((row) => row.id))
}

/** Facet values currently attached to one variant. */
export async function variantAttachedFacetValueIds(
  db: Db,
  variantPublicId: string,
): Promise<Set<number>> {
  const rows = await db
    .select({ id: variantFacetValues.facetValueId })
    .from(variantFacetValues)
    .innerJoin(productVariants, eq(productVariants.id, variantFacetValues.variantId))
    .where(eq(productVariants.publicId, variantPublicId))
  return new Set(rows.map((row) => row.id))
}

/** Current product-level facet values of a product in code form (upsert unchanged comparison). */
export async function loadProductFacetValueRefs(
  db: Db,
  productId: number,
): Promise<FacetValueInput[]> {
  const rows = await db
    .select({ facetCode: facets.code, code: facetValues.code })
    .from(productFacetValues)
    .innerJoin(facetValues, eq(facetValues.id, productFacetValues.facetValueId))
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(eq(productFacetValues.productId, productId))
    .orderBy(facets.code, facetValues.code)
  return rows.map((row) => ({ facetCode: row.facetCode, code: row.code }))
}

export function insertProductFacetValues(
  productPublicId: string,
  facetValueIds: readonly number[],
  now: number,
  guard: SQL = sql`1 = 1`,
): AtomicStatement[] {
  const productId = productIdByPublicId(productPublicId)
  return facetValueIds.map((facetValueId) =>
    guardedInsertStatement(productFacetValues, { productId, facetValueId, createdAt: now }, guard),
  )
}

export function insertVariantFacetValues(
  variantPublicId: string,
  facetValueIds: readonly number[],
  now: number,
  guard: SQL = sql`1 = 1`,
): AtomicStatement[] {
  const variantId = variantIdByPublicId(variantPublicId)
  return facetValueIds.map((facetValueId) =>
    guardedInsertStatement(variantFacetValues, { variantId, facetValueId, createdAt: now }, guard),
  )
}

/** Replaces the whole product-level set under the write guard; the old rows are deleted first. */
export function replaceProductFacetValues(
  db: Db,
  productPublicId: string,
  facetValueIds: readonly number[],
  now: number,
  guard: SQL,
): AtomicStatement[] {
  const productId = productIdByPublicId(productPublicId)
  return [
    db
      .delete(productFacetValues)
      .where(sql`${productFacetValues.productId} = ${productId} AND ${guard}`)
      .toSQL(),
    ...insertProductFacetValues(productPublicId, facetValueIds, now, guard),
  ]
}

/** Replaces the whole variant-level set under the write guard; the old rows are deleted first. */
export function replaceVariantFacetValues(
  db: Db,
  variantPublicId: string,
  facetValueIds: readonly number[],
  now: number,
  guard: SQL,
): AtomicStatement[] {
  const variantId = variantIdByPublicId(variantPublicId)
  return [
    db
      .delete(variantFacetValues)
      .where(sql`${variantFacetValues.variantId} = ${variantId} AND ${guard}`)
      .toSQL(),
    ...insertVariantFacetValues(variantPublicId, facetValueIds, now, guard),
  ]
}

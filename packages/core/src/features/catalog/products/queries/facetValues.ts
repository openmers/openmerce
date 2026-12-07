import { facets, facetValues, productFacetValues, variantFacetValues } from "@openmers/db"
import { eq, inArray } from "drizzle-orm"
import { type Db, inChunks } from "../../../../platform"

export type ProductFacetValueDetail = { facetCode: string; code: string }

/** Product-level facet values by external codes, ordered by facet then value. */
export async function loadProductFacetValues(
  db: Db,
  productId: number,
): Promise<ProductFacetValueDetail[]> {
  const rows = await db
    .select({ facetCode: facets.code, code: facetValues.code })
    .from(productFacetValues)
    .innerJoin(facetValues, eq(facetValues.id, productFacetValues.facetValueId))
    .innerJoin(facets, eq(facets.id, facetValues.facetId))
    .where(eq(productFacetValues.productId, productId))
    .orderBy(facets.code, facetValues.code)
  return rows.map((row) => ({ facetCode: row.facetCode, code: row.code }))
}

/** Variant-level facet values grouped by variant id, ordered by facet then value. */
export async function loadVariantFacetValues(
  db: Db,
  variantIds: readonly number[],
): Promise<Map<number, ProductFacetValueDetail[]>> {
  const rows = await inChunks(variantIds, (chunk) =>
    db
      .select({
        variantId: variantFacetValues.variantId,
        facetCode: facets.code,
        code: facetValues.code,
      })
      .from(variantFacetValues)
      .innerJoin(facetValues, eq(facetValues.id, variantFacetValues.facetValueId))
      .innerJoin(facets, eq(facets.id, facetValues.facetId))
      .where(inArray(variantFacetValues.variantId, chunk))
      .orderBy(facets.code, facetValues.code),
  )
  const out = new Map<number, ProductFacetValueDetail[]>()
  for (const row of rows) {
    const list = out.get(row.variantId) ?? []
    list.push({ facetCode: row.facetCode, code: row.code })
    out.set(row.variantId, list)
  }
  return out
}

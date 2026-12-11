import { products, productTranslations, productVariants, taxCategories } from "@openmers/db"
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import type { RowLoader } from "./rows"

/**
 * One row per non-deleted product translation, using the primary (lowest-id) live variant's SKU and
 * tax category. The import keys on that SKU and only writes channel-neutral translations, so channel
 * overrides are left out and variant-level data the CSV cannot carry is never rewritten.
 */
export function productLoader(p: Pick<Platform, "db">): RowLoader {
  return async (after, limit) => {
    const rows = await p.db
      .select({
        cursor: productTranslations.id,
        sku: productVariants.sku,
        name: productTranslations.name,
        taxCategoryCode: taxCategories.code,
        slug: productTranslations.slug,
        lang: productTranslations.lang,
        description: productTranslations.description,
        seoTitle: productTranslations.seoTitle,
        seoDescription: productTranslations.seoDescription,
        status: products.status,
        facetValues: sql<string | null>`(
          SELECT group_concat(t.pair, '|') FROM (
            SELECT fc.code || ':' || fv.code AS pair
            FROM product_facet_values pfv
            JOIN facet_values fv ON fv.id = pfv.facet_value_id
            JOIN facets fc ON fc.id = fv.facet_id
            WHERE pfv.product_id = ${products.id}
            ORDER BY fc.code, fv.code
          ) t
        )`,
      })
      .from(productTranslations)
      .innerJoin(products, eq(products.id, productTranslations.productId))
      .innerJoin(
        productVariants,
        and(
          eq(productVariants.productId, products.id),
          isNull(productVariants.deletedAt),
          sql`${productVariants.id} = (SELECT MIN(v2.id) FROM product_variants v2
            WHERE v2.product_id = ${products.id} AND v2.deleted_at IS NULL)`,
        ),
      )
      .innerJoin(taxCategories, eq(taxCategories.id, productVariants.taxCategoryId))
      .where(
        and(
          isNull(products.deletedAt),
          isNull(productTranslations.channelId),
          gt(productTranslations.id, after),
        ),
      )
      .orderBy(asc(productTranslations.id))
      .limit(limit)
    return rows.map((r) => ({
      id: r.cursor,
      cells: [
        r.sku,
        r.name,
        r.taxCategoryCode,
        r.slug,
        r.lang,
        r.description ?? "",
        r.seoTitle ?? "",
        r.seoDescription ?? "",
        r.status,
        r.facetValues ?? "",
      ],
    }))
  }
}

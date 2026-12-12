import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"

// Copy statements for `duplicateProduct`: `INSERT ... SELECT` from the source rows inside the same
// `atomic()`. Options and values are matched by code, so the copy's rows are found by the same keys.

/** Joins mapping a source option value (`srcValueId`) to the copy's value: `new_val.id`; `new_opt.id` is its option. */
function valueMap(srcValueId: SQL, newProductId: SQL, left = false): SQL {
  const join = sql.raw(left ? "LEFT JOIN" : "JOIN")
  return sql`${join} option_values src_val ON src_val.id = ${srcValueId}
    ${join} product_options src_opt ON src_opt.id = src_val.option_id
    ${join} product_options new_opt ON new_opt.product_id = ${newProductId} AND new_opt.code = src_opt.code
    ${join} option_values new_val ON new_val.option_id = new_opt.id AND new_val.code = src_val.code`
}

/** Options, option values and their translations of the source product. */
export function copyOptionStatements(
  srcProductId: number,
  newProductId: SQL,
  now: number,
): AtomicStatement[] {
  const optionMap = sql`JOIN product_options src_opt ON src_opt.id = x.option_id
    JOIN product_options new_opt ON new_opt.product_id = ${newProductId} AND new_opt.code = src_opt.code`
  return [
    sqlStatement(sql`INSERT INTO product_options (product_id, code, position, created_at, updated_at)
      SELECT ${newProductId}, code, position, ${now}, ${now}
      FROM product_options WHERE product_id = ${srcProductId}`),
    sqlStatement(sql`INSERT INTO product_option_translations (option_id, lang, name, created_at, updated_at)
      SELECT new_opt.id, x.lang, x.name, ${now}, ${now}
      FROM product_option_translations x ${optionMap} WHERE src_opt.product_id = ${srcProductId}`),
    sqlStatement(sql`INSERT INTO option_values (option_id, code, position, created_at, updated_at)
      SELECT new_opt.id, x.code, x.position, ${now}, ${now}
      FROM option_values x ${optionMap} WHERE src_opt.product_id = ${srcProductId}`),
    sqlStatement(sql`INSERT INTO option_value_translations (option_value_id, lang, name, created_at, updated_at)
      SELECT new_val.id, x.lang, x.name, ${now}, ${now}
      FROM option_value_translations x ${valueMap(sql`x.option_value_id`, newProductId)}
      WHERE src_opt.product_id = ${srcProductId}`),
  ]
}

/** Product-level links: facet values and product/option-value images (same media, no new files). */
export function copyProductLinkStatements(
  srcProductId: number,
  newProductId: SQL,
  now: number,
): AtomicStatement[] {
  return [
    sqlStatement(sql`INSERT INTO product_facet_values (product_id, facet_value_id, created_at)
      SELECT ${newProductId}, facet_value_id, ${now}
      FROM product_facet_values WHERE product_id = ${srcProductId}`),
    sqlStatement(sql`INSERT INTO product_assets (product_id, variant_id, option_value_id, asset_id, position, created_at)
      SELECT ${newProductId}, NULL, new_val.id, x.asset_id, x.position, ${now}
      FROM product_assets x ${valueMap(sql`x.option_value_id`, newProductId, true)}
      WHERE x.product_id = ${srcProductId} AND x.variant_id IS NULL`),
  ]
}

/** Variant-level links: option values, facet values, prices, collections and images. Stock is not copied. */
export function copyVariantLinkStatements(
  srcVariantId: number,
  newVariantId: SQL,
  newProductId: SQL,
  now: number,
): AtomicStatement[] {
  return [
    sqlStatement(sql`INSERT INTO variant_option_values (variant_id, option_id, option_value_id, created_at)
      SELECT ${newVariantId}, new_opt.id, new_val.id, ${now}
      FROM variant_option_values x ${valueMap(sql`x.option_value_id`, newProductId)}
      WHERE x.variant_id = ${srcVariantId}`),
    sqlStatement(sql`INSERT INTO variant_facet_values (variant_id, facet_value_id, created_at)
      SELECT ${newVariantId}, facet_value_id, ${now}
      FROM variant_facet_values WHERE variant_id = ${srcVariantId}`),
    sqlStatement(sql`INSERT INTO prices
        (price_list_id, variant_id, min_qty, amount, compare_at_amount, currency, created_at, updated_at)
      SELECT price_list_id, ${newVariantId}, min_qty, amount, compare_at_amount, currency, ${now}, ${now}
      FROM prices WHERE variant_id = ${srcVariantId}`),
    sqlStatement(sql`INSERT INTO collection_variants (collection_id, variant_id)
      SELECT collection_id, ${newVariantId} FROM collection_variants WHERE variant_id = ${srcVariantId}`),
    sqlStatement(sql`INSERT INTO product_assets (product_id, variant_id, option_value_id, asset_id, position, created_at)
      SELECT ${newProductId}, ${newVariantId}, NULL, asset_id, position, ${now}
      FROM product_assets WHERE variant_id = ${srcVariantId}`),
  ]
}

import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"
import { lowStockStatements, type StockLine, type StockLowStock } from "../../stock"

type Row = { variantId: number; locationId: number; units: number }

function aggregate(lines: readonly StockLine[]): Row[] {
  const by = new Map<string, Row>()
  for (const line of lines) {
    const key = `${line.variantId}:${line.locationId}`
    const prev = by.get(key)
    by.set(key, {
      variantId: line.variantId,
      locationId: line.locationId,
      units: (prev?.units ?? 0) + line.quantity,
    })
  }
  return [...by.values()]
}

/**
 * Commit the shipped quantities the way the stock commit does (`reserved −`, `on_hand −`, one
 * `sale` movement) but per shipment: the guard is the reservation counter, so partial shipments
 * against one reservation keep working. `ref_type = 'fulfillment'` ties the movement to this row.
 */
export function commitStockStatements(
  lines: readonly StockLine[],
  fulfillmentPublicId: string,
  now: number,
  won: SQL,
  lowStock?: StockLowStock,
): AtomicStatement[] {
  const rows = aggregate(lines)
  if (rows.length === 0) return []
  const values = rows.map((r) => `(${r.variantId}, ${r.locationId}, ${r.units})`).join(", ")
  const req = `(SELECT column1 AS variant_id, column2 AS location_id, column3 AS n FROM (VALUES ${values}))`
  const holds = sql`NOT EXISTS (SELECT 1 FROM ${sql.raw(req)} AS req
    LEFT JOIN "stock_levels" s ON s."variant_id" = req.variant_id AND s."location_id" = req.location_id
    WHERE s."variant_id" IS NULL OR s."reserved" < req.n)`
  const guard = sql`${won} AND ${holds}`
  const n = `(SELECT req.n FROM ${req} AS req
    WHERE req.variant_id = "stock_levels"."variant_id" AND req.location_id = "stock_levels"."location_id")`
  // The shipment lowers on_hand and reserved together, so sellable does not change and the
  // crossing helper emits nothing (zero delta). Wired here so the commit path stays covered.
  const lowStockRows = lowStock
    ? lowStockStatements(
        { db: lowStock.db },
        lowStock,
        rows.map((row) => ({ variantId: row.variantId, delta: 0 })),
        guard,
      )
    : []
  return [
    ...lowStockRows,
    sqlStatement(sql`INSERT INTO "stock_movements"
        ("variant_id", "location_id", "kind", "quantity", "units", "ref_type", "ref_id", "created_at")
      SELECT req.variant_id, req.location_id, 'sale', -req.n, -req.n, 'fulfillment',
        (SELECT "id" FROM "fulfillments" WHERE "public_id" = ${fulfillmentPublicId}), ${now}
      FROM ${sql.raw(req)} AS req WHERE ${guard}`),
    sqlStatement(sql`UPDATE "stock_levels"
      SET "reserved" = "reserved" - ${sql.raw(n)}, "on_hand" = "on_hand" - ${sql.raw(n)},
        "version" = "version" + 1, "updated_at" = ${now}
      WHERE ("variant_id", "location_id") IN (SELECT variant_id, location_id FROM ${sql.raw(req)})
        AND ${guard}`),
  ]
}

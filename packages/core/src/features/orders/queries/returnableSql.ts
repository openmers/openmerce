import { sql } from "drizzle-orm"

// Both expressions read `order_lines` aliased `l`. The order read and `requestReturn` share them, so
// the shop never offers more than the server accepts.

/** Delivered units of the line. */
export const deliveredQuantitySql = sql`coalesce((SELECT sum(fl."quantity")
  FROM "fulfillment_lines" fl
  JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
  WHERE fl."order_line_id" = l."id" AND f."state" = 'delivered'), 0)`

/** Delivered units minus those on returns that are not rejected, floored at zero. */
export const returnableQuantitySql = sql`max(0, ${deliveredQuantitySql} - coalesce((
  SELECT sum(json_extract(j.value, '$.quantity'))
  FROM "returns" r, json_each(r."lines") j
  WHERE r."order_id" = l."order_id" AND r."state" <> 'rejected'
    AND json_extract(j.value, '$.order_line_id') = l."id"), 0))`

import { type SQL, sql } from "drizzle-orm"
import type { SQLiteColumn } from "drizzle-orm/sqlite-core"

/**
 * Payload keys removed once a notify row is finished; per event. Only the named fields are dropped,
 * the rest of the payload stays readable for diagnostics.
 */
const SENSITIVE_PAYLOAD_KEYS: Readonly<Record<string, readonly string[]>> = {
  "customer.password_reset": ["email", "token", "url"],
  "admin.invite": ["email", "token", "url"],
  "admin.password_reset": ["email", "token", "url"],
  // Delivery rows carry the rendered snapshot and the raw address until they are sent or dead.
  "notify.send": ["data", "email", "recipient", "token", "url"],
}

/**
 * SQL expression for a finished row's payload: removes the event's sensitive keys and leaves every
 * other event byte-for-byte untouched. Safe to put in the same `UPDATE` as the status transition.
 */
export function scrubSensitivePayloadSql(
  eventColumn: SQLiteColumn,
  payloadColumn: SQLiteColumn,
): SQL {
  const branches = Object.entries(SENSITIVE_PAYLOAD_KEYS).map(([event, keys]) => {
    const paths = sql.join(
      keys.map((key) => sql`${`$.${key}`}`),
      sql`, `,
    )
    return sql`WHEN ${eventColumn} = ${event} THEN json_remove(${payloadColumn}, ${paths})`
  })
  if (branches.length === 0) return sql`${payloadColumn}`
  return sql`(CASE ${sql.join(branches, sql` `)} ELSE ${payloadColumn} END)`
}

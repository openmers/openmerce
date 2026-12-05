import type { EventDefinition } from "./types"

// Lowercase segments separated by dots: `order.placed`, `product.changed`, `stock.bucket_changed`.
const EVENT_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

/**
 * Declares one event. The name is validated at module load; the payload type is compile-time only
 * (the outbox stores the name plus a small JSON payload). Each feature keeps its definitions in its
 * own `events.ts`:
 *
 * `export const ORDER_PLACED = defineEvent<"order.placed", { order: string }>("order.placed")`
 */
export function defineEvent<Name extends string, Payload = undefined>(
  name: Name,
): EventDefinition<Name, Payload> {
  if (!EVENT_NAME.test(name)) throw new RangeError(`invalid event name: ${name}`)
  return { name }
}

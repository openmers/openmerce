import { defineEvent } from "../../events"

/** `catalog` emits this name today (`reindexJob`); the reindex handler reads `payload.product`. */
export const PRODUCT_CHANGED = defineEvent<"product.changed", { product: string }>(
  "product.changed",
)

export const catalogEvents = [PRODUCT_CHANGED] as const

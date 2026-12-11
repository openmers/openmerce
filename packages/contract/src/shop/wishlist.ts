import { z } from "zod"
import { procedure } from "../shared/procedure"

// Favourites (09-built-in-apps/03-favori-listesi): the signed-in customer's own list in the current
// channel; the customer never comes from input. A store that has not enabled the app answers 404.

const ref = z.object({
  productId: z.string().min(1).max(64),
  variantId: z.string().min(1).max(64).nullish(),
})

export const shopWishlistItem = z.object({
  productId: z.string(),
  variantId: z.string().nullable(),
  createdAt: z.number().int(),
})

export const shopWishlist = {
  /** Newest first, at most 200 items. */
  list: procedure.output(z.object({ items: z.array(shopWishlistItem) })),
  /** Idempotent; a product not sold in the channel is 404, a full list 409. */
  add: procedure.input(ref).output(z.object({ ok: z.literal(true) })),
  /** `removed: false` when the item was not on the customer's list. */
  remove: procedure.input(ref).output(z.object({ removed: z.boolean() })),
}

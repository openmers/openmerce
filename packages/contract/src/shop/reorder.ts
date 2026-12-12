import { z } from "zod"
import { procedure } from "../shared/procedure"

// Buy again (03 item 353): adds the signed-in customer's own order lines to the current cart.
// Only names of skipped lines leave the API; current prices and stock are resolved by the cart.
// A guest sends the order's revocable `otk_…` token instead of a session, like `shop.orders.guest`.

const orderId = z.string().min(1).max(64)

const orderRef = z.union([z.object({ token: z.string().min(5).max(200) }), z.object({ orderId })])

export const shopReorder = {
  apply: procedure.input(orderRef).output(
    z.object({
      added: z.number().int().min(0),
      /** Order-line names that could not be re-added (gone, inactive, out of stock, invalid). */
      skipped: z.array(z.string()),
    }),
  ),
}

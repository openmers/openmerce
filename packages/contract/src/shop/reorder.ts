import { z } from "zod"
import { procedure } from "../shared/procedure"

// Buy again (03 item 353): adds the signed-in customer's own order lines to the current cart.
// Only names of skipped lines leave the API; current prices and stock are resolved by the cart.

export const shopReorder = {
  apply: procedure.input(z.object({ orderId: z.string().min(1).max(64) })).output(
    z.object({
      added: z.number().int().min(0),
      /** Order-line names that could not be re-added (gone, inactive, out of stock, invalid). */
      skipped: z.array(z.string()),
    }),
  ),
}

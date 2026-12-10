import { z } from "zod"
import { procedure } from "../shared/procedure"

// Digital downloads (02 item 17.10): same ownership as `shop.orders` (own order, or a guest `otk_…`
// token); another customer's order or entitlement is 404. Only `ent_…` ids leave the API.

const orderRef = z.union([
  z.object({ orderId: z.string().min(1).max(64) }),
  z.object({ token: z.string().min(5).max(200) }),
])

export const downloadSchema = z.object({
  id: z.string(),
  label: z.string(),
  remaining: z.number().int(),
  expiresAt: z.number().int(),
})

export const shopDownloads = {
  list: procedure.input(orderRef).output(z.object({ items: z.array(downloadSchema) })),
  /** Counts one download and returns a short-lived signed link; a guest also sends its token. */
  claim: procedure
    .input(
      z.object({ id: z.string().min(1).max(64), token: z.string().min(5).max(200).optional() }),
    )
    .output(z.object({ url: z.string() })),
}

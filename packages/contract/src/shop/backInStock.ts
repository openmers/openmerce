import { z } from "zod"
import { procedure } from "../shared/procedure"
import { customerEmailSchema } from "./account"

// "Notify me when back in stock": public sign-up for one variant in the current channel. A store that has
// not enabled the app answers 404.

export const shopBackInStock = {
  /** Answers only while the app is enabled; `email` pre-fills the form for a signed-in customer. */
  status: procedure.output(z.object({ email: z.string().nullable() })),
  /**
   * Always `ok` on success, whether or not the address was already subscribed. A variant not sold in the
   * channel is 404; one that can be ordered right now is 409.
   */
  subscribe: procedure
    .input(z.object({ variantId: z.string().min(1).max(64), email: customerEmailSchema }))
    .output(z.object({ ok: z.literal(true) })),
}

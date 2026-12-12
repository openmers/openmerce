import { z } from "zod"
import { procedure } from "../shared/procedure"
import { customerEmailSchema } from "./account"
import { orderRefSchema } from "./orders"

// Checkout (05-sepet §3, §5-6): `reserve` needs an `Idempotency-Key` header (same key + same body
// returns the same reservation); `return` is the payment return page (provider truth → settle).

/** Consent code for the channel's terms page; required when that page is published. */
export const TERMS_CONSENT = "terms"

const name = z.string().trim().max(100).optional()

const okOutput = z.object({ ok: z.literal(true) })

export const shopCheckout = {
  reserve: procedure
    .input(
      z.object({
        paymentMethod: z.string().min(1).max(64),
        /** Required without a session: the guest customer record is found or created by it. */
        email: customerEmailSchema.optional(),
        firstName: name,
        lastName: name,
        /** Consent checkbox codes (e.g. personalized-goods return notice). */
        consents: z.array(z.string().min(1).max(64)).max(20).optional(),
        /** Optional plain-text note from the customer, copied to a customer-visible order note. */
        note: z.string().trim().max(5000).optional(),
        version: z.number().int().min(0).optional(),
      }),
    )
    .output(
      z.object({
        reservation: z.string(),
        expiresAt: z.number().int(),
        next: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("redirect"), url: z.string() }),
          z.object({ kind: z.literal("pending"), instructions: z.record(z.string(), z.unknown()) }),
          /** Placed on confirmation (cash on delivery). */
          z.object({ kind: z.literal("placed") }),
        ]),
        order: orderRefSchema.nullable(),
        /** Guest order link token (`otk_…`), only without a session. */
        guestToken: z.string().nullable(),
      }),
    ),
  return: procedure
    .input(
      z.object({
        reservation: z.string().min(1).max(64),
        /** Provider reference from the return URL; defaults to the reservation id. */
        reference: z.string().min(1).max(200).optional(),
      }),
    )
    .output(
      z.object({
        status: z.enum(["placed", "pending", "failed"]),
        order: orderRefSchema.nullable(),
        guestToken: z.string().nullable(),
      }),
    ),
  /**
   * Mobile → WebView session transfer (08-kimlik-dogrulama §5). `issue` needs the signed cart
   * cookie of a customer's cart; `redeem` is single use and unknown/expired/used codes look alike.
   */
  handoff: {
    issue: procedure.output(z.object({ code: z.string(), expiresAt: z.number().int() })),
    redeem: procedure.input(z.object({ code: z.string().min(1).max(2048) })).output(okOutput),
  },
}

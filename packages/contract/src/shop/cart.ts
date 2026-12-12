import { z } from "zod"
import { procedure } from "../shared/procedure"
import { customerEmailSchema, shopAddressInput } from "./account"

// Shop cart (05-sepet §1-2): RPC only (POST), `no-store`. The cart comes from the signed `om_c`
// cookie (guest) or the `om_s` session; amounts are never stored, every response is recalculated.

const money = z.number().int()
const version = z.number().int().min(0).optional()
const publicId = z.string().min(1).max(64)
// Core checks the real limits (at most 10 fields, text up to 1000 code points after trimming); the
// string bound leaves room for surrogate pairs and stripped whitespace so a valid value never fails here.
const personalizationInput = z
  .record(z.string().max(64), z.union([z.string().max(4000), z.boolean()]).nullable())
  .refine((value) => Object.keys(value).length <= 10, { message: "at most 10 fields" })

export const shopCartView = z.object({
  cart: z
    .object({
      id: z.string(),
      version: z.number().int(),
      currency: z.string(),
      email: z.string().nullable(),
      couponCodes: z.array(z.string()),
      shippingAddress: z.record(z.string(), z.unknown()).nullable(),
      /** `null` means the billing address is the same as the shipping address. */
      billingAddress: z.record(z.string(), z.unknown()).nullable(),
      shippingMethod: z.string().nullable(),
      lines: z.array(
        z.object({
          variant: z.string(),
          lineKey: z.string(),
          name: z.string(),
          sku: z.string(),
          quantity: z.number().int(),
          /** Submitted personalization values; `null` when the line has none. */
          personalization: z.record(z.string(), z.unknown()).nullable(),
          /** Field key → short-lived signed link of an uploaded personalization image. */
          images: z.record(z.string(), z.string()),
          /** `false`: no price in this currency; checkout rejects the cart. */
          available: z.boolean(),
          unitPrice: money,
          amount: money,
          discount: money,
          tax: money,
          gross: money,
        }),
      ),
      shippingOptions: z.array(z.object({ id: z.string(), name: z.string(), amount: money })),
      paymentMethods: z.array(z.object({ code: z.string(), name: z.string() })),
      totals: z.object({
        subtotal: money,
        discount: money,
        shipping: money,
        tax: money,
        net: money,
        gross: money,
      }),
    })
    .nullable(),
})

export const shopCart = {
  /** `cart: null` when there is none yet (nothing is created by reading). */
  get: procedure.output(shopCartView),
  addLine: procedure
    .input(
      z.object({
        variant: publicId,
        quantity: z.number().int().min(1).max(9999),
        personalization: personalizationInput.optional(),
        version,
      }),
    )
    .output(shopCartView),
  updateLine: procedure
    .input(
      z.object({
        variant: publicId,
        lineKey: z.string().max(128),
        quantity: z.number().int().min(1).max(9999),
        version,
      }),
    )
    .output(shopCartView),
  removeLine: procedure
    .input(z.object({ variant: publicId, lineKey: z.string().max(128), version }))
    .output(shopCartView),
  applyCoupon: procedure
    .input(z.object({ code: z.string().trim().min(1).max(64), version }))
    .output(shopCartView),
  removeCoupon: procedure
    .input(z.object({ code: z.string().trim().min(1).max(64), version }))
    .output(shopCartView),
  /** `null` clears the selection. */
  setShippingMethod: procedure
    .input(z.object({ method: publicId.nullable(), version }))
    .output(shopCartView),
  setAddress: procedure
    .input(
      z.object({
        shipping: shopAddressInput,
        billing: shopAddressInput.optional(),
        email: customerEmailSchema.optional(),
        version,
      }),
    )
    .output(shopCartView),
}

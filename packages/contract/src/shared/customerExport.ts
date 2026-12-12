import { z } from "zod"

// Personal data copy of one customer (right of access): shared by the shop account download and the
// admin export. Sections hit a row cap are named in `truncated`.

const json = z.record(z.string(), z.unknown()).nullable()
const at = z.number().int()
const atOrNull = z.number().int().nullable()

export const customerDataExportSchema = z.object({
  exportedAt: at,
  truncated: z.array(z.string()),
  profile: z.object({
    id: z.string(),
    email: z.string(),
    emailVerifiedAt: atOrNull,
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
    companyName: z.string().nullable(),
    phone: z.string().nullable(),
    locale: z.string().nullable(),
    source: z.string(),
    state: z.string(),
    customFields: json,
    deletionRequestedAt: atOrNull,
    createdAt: at,
    updatedAt: at,
  }),
  addresses: z.array(z.record(z.string(), z.unknown())),
  paymentMethods: z.array(
    z.object({
      id: z.string(),
      handler: z.string(),
      brand: z.string().nullable(),
      last4: z.string().nullable(),
      expMonth: atOrNull,
      expYear: atOrNull,
      isDefault: z.boolean(),
      createdAt: at,
    }),
  ),
  orders: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      placedAt: at,
      state: z.string(),
      paymentStatus: z.string(),
      fulfillmentStatus: z.string(),
      currency: z.string(),
      subtotalNet: at,
      taxTotal: at,
      discountTotal: at,
      shippingTotal: at,
      totalGross: at,
      shippingAddress: json,
      billingAddress: json,
      lang: z.string(),
      lines: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          sku: z.string(),
          quantity: at,
          unitPriceGross: at,
          personalization: json,
        }),
      ),
    }),
  ),
  returns: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      state: z.string(),
      kind: z.string(),
      reason: z.string().nullable(),
      lines: z.array(z.object({ lineId: z.string().nullable(), quantity: at })),
      createdAt: at,
    }),
  ),
  consents: z.array(
    z.object({
      channel: z.string(),
      purpose: z.string(),
      status: z.string(),
      source: z.string(),
      textVersion: z.string().nullable(),
      createdAt: at,
    }),
  ),
  favourites: z.array(
    z.object({ productId: z.string(), variantId: z.string().nullable(), createdAt: at }),
  ),
  reviews: z.array(
    z.object({
      id: z.string(),
      productId: z.string(),
      rating: z.number().int(),
      title: z.string().nullable(),
      body: z.string(),
      displayName: z.string(),
      status: z.string(),
      verifiedPurchase: z.boolean(),
      locale: z.string(),
      createdAt: at,
      editedAt: at.nullable(),
    }),
  ),
  backInStock: z.array(
    z.object({
      variantId: z.string(),
      email: z.string(),
      locale: z.string(),
      createdAt: at,
      notifiedAt: at.nullable(),
    }),
  ),
})

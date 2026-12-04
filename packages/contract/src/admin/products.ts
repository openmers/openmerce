import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin catalog surface (roadmap 15.3, 15.11): product + variant writes and normalized reads.
// The read model (`catalog_index`, `product_view`) and shop endpoints are out of scope for this file.

const langSchema = z.string().trim().min(2).max(10)
const codeSchema = z.string().trim().min(1).max(100)
const slugSchema = z.string().trim().min(1).max(200)
const nameSchema = z.string().trim().min(1).max(300)
const intOrNull = z.number().int().min(0).nullish()
const jsonObject = z.record(z.string(), z.unknown()).nullish()
/** Only `active` products are visible to the shop; create defaults to `draft`. */
export const productStatusSchema = z.enum(["draft", "active", "archived"])

const translationSchema = z.object({
  lang: langSchema,
  name: nameSchema,
  slug: slugSchema,
  description: z.string().max(50_000).nullish(),
  seoTitle: z.string().max(200).nullish(),
  seoDescription: z.string().max(500).nullish(),
})

const optionSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  position: z.number().int().min(0).optional(),
  values: z
    .array(
      z.object({
        code: codeSchema,
        name: nameSchema,
        position: z.number().int().min(0).optional(),
      }),
    )
    .min(1)
    .max(100),
})

const variantInputSchema = z.object({
  sku: z.string().trim().min(1).max(200),
  taxCategoryCode: codeSchema,
  barcode: z.string().trim().max(100).nullish(),
  weight: intOrNull,
  length: intOrNull,
  width: intOrNull,
  height: intOrNull,
  trackInventory: z.boolean().optional(),
  allowBackorder: z.boolean().optional(),
  backorderFloor: z.number().int().max(0).nullish(),
  minOrderQty: intOrNull,
  orderMultiple: intOrNull,
  fulfillmentType: z.enum(["physical", "digital"]).optional(),
  leadTimeDays: intOrNull,
  optionValues: z
    .array(z.object({ option: codeSchema, value: codeSchema }))
    .max(20)
    .optional(),
})

const productPatchSchema = z.object({
  status: productStatusSchema.optional(),
  robots: z.string().max(200).nullish(),
  personalization: jsonObject,
  withdrawalExemptKind: z.string().max(50).nullish(),
  customFields: jsonObject,
  metadata: jsonObject,
  privateMetadata: jsonObject,
})

const variantPatchSchema = variantInputSchema
  .omit({ optionValues: true })
  .partial()
  .extend({ taxCategoryCode: codeSchema.optional() })

const productListItemSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  status: productStatusSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  name: z.string(),
  slug: z.string(),
})

const variantDetailSchema = z.object({
  publicId: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  taxCategoryCode: z.string(),
  weight: z.number().int().nullable(),
  length: z.number().int().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  trackInventory: z.boolean(),
  allowBackorder: z.boolean(),
  backorderFloor: z.number().int().nullable(),
  minOrderQty: z.number().int().nullable(),
  orderMultiple: z.number().int().nullable(),
  fulfillmentType: z.enum(["physical", "digital"]),
  leadTimeDays: z.number().int().nullable(),
  version: z.number().int(),
  optionValues: z.array(z.object({ option: z.string(), value: z.string() })),
  channels: z.array(z.string()),
})

const productDetailSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  status: productStatusSchema,
  robots: z.string().nullable(),
  personalization: z.record(z.string(), z.unknown()).nullable(),
  withdrawalExemptKind: z.string().nullable(),
  customFields: z.record(z.string(), z.unknown()).nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  privateMetadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  translations: z.array(
    z.object({
      lang: z.string(),
      name: z.string(),
      slug: z.string(),
      description: z.string().nullable(),
      seoTitle: z.string().nullable(),
      seoDescription: z.string().nullable(),
    }),
  ),
  options: z.array(
    z.object({
      code: z.string(),
      position: z.number().int(),
      name: z.string(),
      values: z.array(z.object({ code: z.string(), position: z.number().int(), name: z.string() })),
    }),
  ),
  variants: z.array(variantDetailSchema),
  channels: z.array(z.string()),
})

const writeResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  version: z.number().int(),
})

/** `admin.products.list`: cursor-paginated, `updated_at` descending; only `public_id` is exposed. */
export const adminProductsList = adminProcedure("products:read")
  .meta(agentTool({ risk: "read", summary: "List products, most recently updated first." }))
  .input(cursorInputSchema.extend({ status: productStatusSchema.optional() }))
  .output(pageSchema(productListItemSchema))

/** `admin.products.get`: normalized read (write tables), 404 if missing. */
export const adminProductsGet = adminProcedure("products:read")
  .meta(agentTool({ risk: "read", summary: "Read one product with translations and variants." }))
  .input(z.object({ publicId: z.string().min(1).max(64) }))
  .output(productDetailSchema)

/** Input of `admin.products.create`; exported so clients validate forms with the same rules. */
export const productCreateInputSchema = z.object({
  publicId: z.string().min(1).max(64).optional(),
  translations: z.array(translationSchema).min(1).max(50),
  options: z.array(optionSchema).max(20).optional(),
  variants: z.array(variantInputSchema).min(1).max(500),
  ...productPatchSchema.shape,
})

/** Input of `admin.products.update`; exported so clients validate forms with the same rules. */
export const productUpdateInputSchema = z.object({
  publicId: z.string().min(1).max(64),
  version: z.number().int().min(0),
  translations: z.array(translationSchema).min(1).max(50).optional(),
  patch: productPatchSchema,
})

/** `admin.products.create`: product + translations + options + variants in one `atomic()`; no price/stock. */
export const adminProductsCreate = adminProcedure("products:write")
  .meta(
    agentTool({ risk: "write", summary: "Create a draft product with translations and variants." }),
  )
  .input(productCreateInputSchema)
  .output(writeResultSchema)

/** `admin.products.update`: conditional on `version`; 409 `CONFLICT` on conflict. */
export const adminProductsUpdate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Update fields or translations of a draft product." }))
  .input(productUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.products.delete`: soft delete; conditional on `version`. */
export const adminProductsDelete = adminProcedure("products:delete")
  .meta(agentTool({ risk: "destructive", summary: "Delete a product and its variants." }))
  .input(z.object({ publicId: z.string().min(1).max(64), version: z.number().int().min(0) }))
  .output(writeResultSchema)

export const adminVariantsCreate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Add a variant to a product." }))
  .input(z.object({ productPublicId: z.string().min(1).max(64), variant: variantInputSchema }))
  .output(writeResultSchema)

export const adminVariantsUpdate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Update a product variant." }))
  .input(
    z.object({
      publicId: z.string().min(1).max(64),
      productPublicId: z.string().min(1).max(64),
      version: z.number().int().min(0),
      patch: variantPatchSchema,
    }),
  )
  .output(writeResultSchema)

export const adminVariantsRemove = adminProcedure("products:delete")
  .input(
    z.object({
      publicId: z.string().min(1).max(64),
      productPublicId: z.string().min(1).max(64),
      version: z.number().int().min(0),
    }),
  )
  .output(z.object({ ok: z.literal(true), publicId: z.string() }))

export const adminProducts = {
  list: adminProductsList,
  get: adminProductsGet,
  create: adminProductsCreate,
  update: adminProductsUpdate,
  delete: adminProductsDelete,
  variants: {
    create: adminVariantsCreate,
    update: adminVariantsUpdate,
    remove: adminVariantsRemove,
  },
}

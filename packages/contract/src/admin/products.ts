import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import {
  adminProductsCreateMany,
  adminProductsDeleteMany,
  adminProductsImportCsv,
  adminProductsUpsertMany,
  PRODUCT_IMPORT_MAX_CSV_CHARS,
  productImportResultSchema,
  productImportRowSchema,
} from "./productBulk"
import { adminProductsDigital } from "./productDigital"
import {
  productCreateInputSchema,
  productRefSchema,
  productStatusSchema,
  productUpdateInputSchema,
  variantInputSchema,
  variantPatchSchema,
  writeResultSchema,
} from "./productSchemas"

export {
  productCreateInputSchema,
  productStatusSchema,
  productUpdateInputSchema,
} from "./productSchemas"

// Admin catalog surface (roadmap 15.3, 15.11): product + variant writes and normalized reads.
// The read model (`catalog_index`, `product_view`) and shop endpoints are out of scope for this file.

const productListItemSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  status: productStatusSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  name: z.string(),
  slug: z.string(),
  /** True when an active variant has no price in the channel's default list; false without one. */
  hasUnpricedVariant: z.boolean().optional(),
})

const facetValueDetailSchema = z.object({ facetCode: z.string(), code: z.string() })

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
  facetValues: z.array(facetValueDetailSchema),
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
  facetValues: z.array(facetValueDetailSchema),
  channels: z.array(z.string()),
})

/** `admin.products.list`: cursor-paginated, `updated_at` descending; only `public_id` is exposed. */
export const adminProductsList = adminProcedure("products:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List products, most recently updated first; optional name/SKU search.",
    }),
  )
  .input(
    cursorInputSchema.extend({
      status: productStatusSchema.optional(),
      q: z.string().trim().max(100).optional(),
    }),
  )
  .output(pageSchema(productListItemSchema))

/** `admin.products.get`: normalized read (write tables), 404 if missing. */
export const adminProductsGet = adminProcedure("products:read")
  .meta(agentTool({ risk: "read", summary: "Read one product with translations and variants." }))
  .input(z.object({ publicId: z.string().min(1).max(64) }))
  .output(productDetailSchema)

/** `admin.products.create`: product + translations + options + variants in one `atomic()`; no price/stock. */
export const adminProductsCreate = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Create a draft product with translations, variants and facet values.",
    }),
  )
  .input(productCreateInputSchema)
  .output(writeResultSchema)

/** `admin.products.update`: conditional on `version`; 409 `CONFLICT` on conflict. */
export const adminProductsUpdate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Update fields or translations of a draft product." }))
  .input(productUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.products.duplicate`: draft copy with free slugs/SKUs; prices and links copied, stock not. */
export const adminProductsDuplicate = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Copy a product as a new draft with unique slugs and SKUs; stock is not copied.",
    }),
  )
  .input(z.object({ publicId: z.string().min(1).max(64) }))
  .output(writeResultSchema)

/** `admin.products.delete`: soft delete; conditional on `version`. */
export const adminProductsDelete = adminProcedure("products:delete")
  .meta(agentTool({ risk: "destructive", summary: "Delete a product and its variants." }))
  .input(productRefSchema)
  .output(writeResultSchema)

export {
  adminProductsCreateMany,
  adminProductsDeleteMany,
  adminProductsImportCsv,
  adminProductsUpsertMany,
  PRODUCT_IMPORT_MAX_CSV_CHARS,
  productImportResultSchema,
  productImportRowSchema,
}

export const adminVariantsCreate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Add a variant with facet values to a product." }))
  .input(z.object({ productPublicId: z.string().min(1).max(64), variant: variantInputSchema }))
  .output(writeResultSchema)

export const adminVariantsUpdate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Update a product variant or its facet values." }))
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
  .meta(agentTool({ risk: "destructive", summary: "Remove one variant from a product." }))
  .input(
    z.object({
      publicId: z.string().min(1).max(64),
      productPublicId: z.string().min(1).max(64),
      version: z.number().int().min(0),
    }),
  )
  .output(z.object({ ok: z.literal(true), publicId: z.string() }))

export const adminVariantsChangeUnitFactor = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Change a variant's unit factor when it has no open reservation or order.",
    }),
  )
  .input(
    z.object({
      variantId: z.string().min(1).max(64),
      unitFactor: z.number().int().min(1),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))

export const adminProducts = {
  list: adminProductsList,
  get: adminProductsGet,
  create: adminProductsCreate,
  createMany: adminProductsCreateMany,
  upsertMany: adminProductsUpsertMany,
  importCsv: adminProductsImportCsv,
  update: adminProductsUpdate,
  duplicate: adminProductsDuplicate,
  delete: adminProductsDelete,
  deleteMany: adminProductsDeleteMany,
  variants: {
    create: adminVariantsCreate,
    update: adminVariantsUpdate,
    remove: adminVariantsRemove,
    changeUnitFactor: adminVariantsChangeUnitFactor,
  },
  digital: adminProductsDigital,
}

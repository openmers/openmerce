import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin shipping methods surface (roadmap stage 2, 14.11): full write + list/get CRUD and per-channel
// assignment. The calculator code/arguments are validated against the built-in calculators in `core`.

const publicIdSchema = z.string().min(1).max(64)
const jsonRecord = z.record(z.string(), z.unknown())

const shippingMethodPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  /** Zone `public_id`; `null` means the method ships everywhere. */
  zoneId: publicIdSchema.nullish(),
  checkerCode: z.string().trim().max(100).nullish(),
  checkerArgs: jsonRecord.nullish(),
  calculatorCode: z.string().trim().min(1).max(100).optional(),
  calculatorArgs: jsonRecord.optional(),
  /** Tax category `code` (e.g. `standard`). */
  taxCategoryCode: z.string().trim().min(1).max(100).optional(),
  /** Store pickup `stock_locations.public_id`; `null` means not pickup. */
  pickupLocationId: publicIdSchema.nullish(),
})

/** Input of `admin.shippingMethods.create`; exported so clients validate forms with the same rules. */
export const shippingMethodCreateInputSchema = shippingMethodPatchSchema.extend({
  publicId: publicIdSchema.optional(),
  name: z.string().trim().min(1).max(200),
  calculatorCode: z.string().trim().min(1).max(100),
  calculatorArgs: jsonRecord.default({}),
  taxCategoryCode: z.string().trim().min(1).max(100),
})

/** Input of `admin.shippingMethods.update`; partial patch, references are `public_id`s. */
export const shippingMethodUpdateInputSchema = z.object({
  publicId: publicIdSchema,
  patch: shippingMethodPatchSchema,
})

export const shippingMethodSetChannelsInputSchema = z.object({
  publicId: publicIdSchema,
  channelIds: z.array(publicIdSchema).max(100),
})

const shippingMethodBaseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  zoneId: z.string().nullable(),
  checkerCode: z.string().nullable(),
  checkerArgs: jsonRecord.nullable(),
  calculatorCode: z.string(),
  calculatorArgs: jsonRecord,
  taxCategoryCode: z.string(),
  pickupLocationId: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const shippingMethodDetailSchema = shippingMethodBaseSchema.extend({
  channelIds: z.array(z.string()),
})

const writeResultSchema = z.object({ ok: z.literal(true), publicId: z.string() })

/** `admin.shippingMethods.list`: cursor-paginated methods linked to the request channel or to none. */
export const adminShippingMethodsList = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      name: "shipping_methods_list",
      summary: "List shipping methods of the current channel and methods with no channel.",
    }),
  )
  .input(cursorInputSchema)
  .output(pageSchema(shippingMethodBaseSchema))

/** `admin.shippingMethods.get`: one method with its channel ids. */
export const adminShippingMethodsGet = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      name: "shipping_methods_get",
      summary: "Read one shipping method with its channels.",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(shippingMethodDetailSchema)

/** `admin.shippingMethods.create`: linked to the caller's channel by default. */
export const adminShippingMethodsCreate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      name: "shipping_methods_create",
      summary: "Create a shipping method; it is offered on the current channel.",
    }),
  )
  .input(shippingMethodCreateInputSchema)
  .output(writeResultSchema)

/** `admin.shippingMethods.update`: partial patch; unknown references are `INVALID_INPUT`. */
export const adminShippingMethodsUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      name: "shipping_methods_update",
      summary: "Update a shipping method's calculator, zone or tax category.",
    }),
  )
  .input(shippingMethodUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.shippingMethods.duplicate`: inactive copy (no channels) with a " (copy)" name. */
export const adminShippingMethodsDuplicate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      name: "shipping_methods_duplicate",
      summary:
        "Copy a shipping method with its rates and rules as a new inactive one (no channels).",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(writeResultSchema)

/** `admin.shippingMethods.delete`: refuses a method referenced by a cart or an order shipping line. */
export const adminShippingMethodsDelete = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "shipping_methods_delete",
      summary: "Delete an unused shipping method; methods in use must be unassigned instead.",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(writeResultSchema)

/** `admin.shippingMethods.setChannels`: replaces the whole set; an empty list offers it nowhere. */
export const adminShippingMethodsSetChannels = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "shipping_methods_set_channels",
      summary:
        "Replace a shipping method's channel assignment; an empty list disables it everywhere.",
    }),
  )
  .input(shippingMethodSetChannelsInputSchema)
  .output(z.object({ ok: z.literal(true), publicId: z.string(), channelIds: z.array(z.string()) }))

export const adminShippingMethods = {
  list: adminShippingMethodsList,
  get: adminShippingMethodsGet,
  create: adminShippingMethodsCreate,
  update: adminShippingMethodsUpdate,
  duplicate: adminShippingMethodsDuplicate,
  delete: adminShippingMethodsDelete,
  setChannels: adminShippingMethodsSetChannels,
}

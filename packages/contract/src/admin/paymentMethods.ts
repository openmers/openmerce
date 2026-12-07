import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin payment methods surface (roadmap stage 2, 14.11): full write + list/get CRUD and per-channel
// assignment. The handler/checker code and arguments are validated against the built-in registries in
// `core`. Methods are identified by their externally visible `code` (there is no `public_id`).

const codeSchema = z.string().trim().min(1).max(64)
const publicIdSchema = z.string().min(1).max(64)
const jsonRecord = z.record(z.string(), z.unknown())

const paymentMethodPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  /** Ordering among the offered methods. */
  position: z.number().int().min(0).optional(),
  handlerCode: z.string().trim().min(1).max(100).optional(),
  handlerArgs: jsonRecord.optional(),
  checkerCode: z.string().trim().max(100).nullish(),
  checkerArgs: jsonRecord.nullish(),
  enabled: z.boolean().optional(),
})

/** Input of `admin.paymentMethods.create`; exported so clients validate forms with the same rules. */
export const paymentMethodCreateInputSchema = paymentMethodPatchSchema.extend({
  code: codeSchema,
  name: z.string().trim().min(1).max(200),
  handlerCode: z.string().trim().min(1).max(100),
})

/** Input of `admin.paymentMethods.update`; partial patch, the code identifies the row. */
export const paymentMethodUpdateInputSchema = z.object({
  code: codeSchema,
  patch: paymentMethodPatchSchema,
})

export const paymentMethodSetChannelsInputSchema = z.object({
  code: codeSchema,
  channelIds: z.array(publicIdSchema).max(100),
})

const paymentMethodBaseSchema = z.object({
  code: z.string(),
  name: z.string(),
  position: z.number().int(),
  handlerCode: z.string(),
  handlerArgs: jsonRecord,
  checkerCode: z.string().nullable(),
  checkerArgs: jsonRecord.nullable(),
  enabled: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const paymentMethodDetailSchema = paymentMethodBaseSchema.extend({
  channelIds: z.array(z.string()),
})

const writeResultSchema = z.object({ ok: z.literal(true), code: z.string() })

/** `admin.paymentMethods.list`: cursor-paginated methods linked to the request channel or to none. */
export const adminPaymentMethodsList = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      name: "payment_methods_list",
      summary: "List payment methods of the current channel and methods with no channel.",
    }),
  )
  .input(cursorInputSchema.extend({ enabled: z.boolean().optional() }))
  .output(pageSchema(paymentMethodBaseSchema))

/** `admin.paymentMethods.get`: one method with its channel ids. */
export const adminPaymentMethodsGet = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      name: "payment_methods_get",
      summary: "Read one payment method with its channels and handler arguments.",
    }),
  )
  .input(z.object({ code: codeSchema }))
  .output(paymentMethodDetailSchema)

/** `admin.paymentMethods.create`: linked to the caller's channel by default. */
export const adminPaymentMethodsCreate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      name: "payment_methods_create",
      summary: "Create a payment method; the agent creates it disabled.",
    }),
  )
  .input(paymentMethodCreateInputSchema)
  .output(writeResultSchema)

/** `admin.paymentMethods.update`: partial patch; unknown handler/checker codes are `INVALID_INPUT`. */
export const adminPaymentMethodsUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      name: "payment_methods_update",
      summary: "Update a payment method's handler, arguments or position.",
    }),
  )
  .input(paymentMethodUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.paymentMethods.delete`: refuses a method referenced by a payment, pending or reservation. */
export const adminPaymentMethodsDelete = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "payment_methods_delete",
      summary: "Delete an unused payment method; methods in use must be disabled instead.",
    }),
  )
  .input(z.object({ code: codeSchema }))
  .output(writeResultSchema)

/** `admin.paymentMethods.setChannels`: replaces the whole set; an empty list offers it nowhere. */
export const adminPaymentMethodsSetChannels = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "payment_methods_set_channels",
      summary:
        "Replace a payment method's channel assignment; an empty list disables it everywhere.",
    }),
  )
  .input(paymentMethodSetChannelsInputSchema)
  .output(z.object({ ok: z.literal(true), code: z.string(), channelIds: z.array(z.string()) }))

export const adminPaymentMethods = {
  list: adminPaymentMethodsList,
  get: adminPaymentMethodsGet,
  create: adminPaymentMethodsCreate,
  update: adminPaymentMethodsUpdate,
  delete: adminPaymentMethodsDelete,
  setChannels: adminPaymentMethodsSetChannels,
}

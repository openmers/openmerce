import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin promotions surface (roadmap stage 2, 14.11): full write + list/get CRUD and per-channel
// assignment. Condition/action codes are validated against the operation registries in `core`.

const publicIdSchema = z.string().min(1).max(64)
const timestamp = z.number().int().min(0).nullish()
const ruleSchema = z.object({
  code: z.string().trim().min(1).max(100),
  args: z.record(z.string(), z.unknown()).optional(),
})

const promotionPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  startsAt: timestamp,
  endsAt: timestamp,
  enabled: z.boolean().optional(),
  priority: z.number().int().optional(),
  couponCode: z.string().trim().max(100).nullish(),
  usageLimit: z.number().int().min(0).nullish(),
  perCustomerLimit: z.number().int().min(0).nullish(),
  conditions: z.array(ruleSchema).max(50).optional(),
  actions: z.array(ruleSchema).max(50).optional(),
  stackable: z.boolean().optional(),
  applyToContract: z.boolean().optional(),
})

/** Input of `admin.promotions.create`; exported so clients validate forms with the same rules. */
export const promotionCreateInputSchema = promotionPatchSchema.extend({
  publicId: publicIdSchema.optional(),
  name: z.string().trim().min(1).max(200),
})

/** Input of `admin.promotions.update`; the patch is conditional on `version`. */
export const promotionUpdateInputSchema = z.object({
  publicId: publicIdSchema,
  version: z.number().int().min(0),
  patch: promotionPatchSchema,
})

export const promotionSetChannelsInputSchema = z.object({
  publicId: publicIdSchema,
  channelIds: z.array(publicIdSchema).max(100),
})

const promotionBaseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  version: z.number().int(),
  startsAt: z.number().int().nullable(),
  endsAt: z.number().int().nullable(),
  enabled: z.boolean(),
  priority: z.number().int(),
  couponCode: z.string().nullable(),
  usageLimit: z.number().int().nullable(),
  perCustomerLimit: z.number().int().nullable(),
  used: z.number().int(),
  stackable: z.boolean(),
  applyToContract: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const storedRuleSchema = z.object({
  code: z.string(),
  args: z.record(z.string(), z.unknown()),
})

const promotionDetailSchema = promotionBaseSchema.extend({
  conditions: z.array(storedRuleSchema),
  actions: z.array(storedRuleSchema),
  channelIds: z.array(z.string()),
})

const writeResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  version: z.number().int(),
})

/** `admin.promotions.list`: cursor-paginated promotions linked to the request channel or to none. */
export const adminPromotionsList = adminProcedure("promotions:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "List promotions of the current channel and promotions with no channel; filter by text in the name or coupon code.",
    }),
  )
  .input(
    cursorInputSchema.extend({
      enabled: z.boolean().optional(),
      q: z.string().trim().max(100).optional(),
    }),
  )
  .output(pageSchema(promotionBaseSchema))

/** `admin.promotions.get`: one promotion with conditions, actions and channel ids. */
export const adminPromotionsGet = adminProcedure("promotions:read")
  .meta(agentTool({ risk: "read", summary: "Read one promotion with its rules and channels." }))
  .input(z.object({ publicId: publicIdSchema }))
  .output(promotionDetailSchema)

/** `admin.promotions.create`: linked to the caller's channel by default. */
export const adminPromotionsCreate = adminProcedure("promotions:write")
  .meta(agentTool({ risk: "write", summary: "Create a promotion; the agent creates it disabled." }))
  .input(promotionCreateInputSchema)
  .output(writeResultSchema)

/** `admin.promotions.update`: conditional on `version`; 409 `CONFLICT` on conflict. */
export const adminPromotionsUpdate = adminProcedure("promotions:write")
  .meta(agentTool({ risk: "write", summary: "Update a promotion's rules, dates or limits." }))
  .input(promotionUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.promotions.duplicate`: disabled copy with a free coupon code; usage is not copied. */
export const adminPromotionsDuplicate = adminProcedure("promotions:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Copy a promotion as a new disabled one with a unique coupon code; usage is reset.",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(writeResultSchema)

/** `admin.promotions.delete`: refuses a promotion that has usage or order-adjustment references. */
export const adminPromotionsDelete = adminProcedure("promotions:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Delete an unused promotion; used promotions must be disabled instead.",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(z.object({ ok: z.literal(true), publicId: z.string() }))

/** `admin.promotions.setChannels`: replaces the whole set; an empty list means it runs nowhere. */
export const adminPromotionsSetChannels = adminProcedure("promotions:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "promotions_set_channels",
      summary: "Replace a promotion's channel assignment; an empty list disables it everywhere.",
    }),
  )
  .input(promotionSetChannelsInputSchema)
  .output(z.object({ ok: z.literal(true), publicId: z.string(), channelIds: z.array(z.string()) }))

export const adminPromotions = {
  list: adminPromotionsList,
  get: adminPromotionsGet,
  create: adminPromotionsCreate,
  update: adminPromotionsUpdate,
  duplicate: adminPromotionsDuplicate,
  delete: adminPromotionsDelete,
  setChannels: adminPromotionsSetChannels,
}

import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin stock surface (roadmap 17): warehouse list/create, reading/adjusting variant stock.
// Reservation lives in checkout's `atomic()`; there is no endpoint here.

const publicIdSchema = z.string().min(1).max(64)
const text = z.string().trim().max(200).nullish()

const locationSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  countryCode: z.string().nullable(),
  active: z.boolean(),
  pickupEnabled: z.boolean(),
  channelPriority: z.number().int().nullable(),
})

export const adminStockLocationsList = adminProcedure("stock:read")
  .meta(agentTool({ risk: "read", summary: "List stock locations (warehouses)." }))
  .input(z.object({}))
  .output(z.array(locationSchema))

/** Creates a warehouse; if `channelPriority` is given, also links it to `ctx.channel`. */
export const adminStockLocationsCreate = adminProcedure("stock:write")
  .meta(agentTool({ risk: "write", summary: "Create a stock location and optionally link it." }))
  .input(
    z.object({
      name: z.string().trim().min(1).max(200),
      addressLine1: text,
      addressLine2: text,
      city: text,
      region: text,
      district: text,
      postalCode: z.string().trim().max(20).nullish(),
      countryCode: z
        .string()
        .regex(/^[A-Z]{2}$/)
        .nullish(),
      active: z.boolean().optional(),
      pickupEnabled: z.boolean().optional(),
      channelPriority: z.number().int().min(0).optional(),
    }),
  )
  .output(z.object({ ok: z.literal(true), publicId: z.string() }))

export const adminStockLevelsGet = adminProcedure("stock:read")
  .meta(agentTool({ risk: "read", summary: "Read a variant's stock at each location." }))
  .input(z.object({ variantPublicId: publicIdSchema }))
  .output(
    z.array(
      z.object({
        location: z.string(),
        onHand: z.number().int(),
        reserved: z.number().int(),
        safety: z.number().int(),
        available: z.number().int(),
        version: z.number().int(),
      }),
    ),
  )

/**
 * Channel stock per tracked variant, summed over the channel's warehouses. `q` matches SKU or
 * product name; `lowOnly` keeps variants at or below the channel's low-stock threshold.
 */
export const adminStockLevelsList = adminProcedure("stock:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "List channel stock per variant (search by SKU or product name; lowOnly = at or below the low-stock threshold).",
    }),
  )
  .input(
    cursorInputSchema.extend({
      q: z.string().trim().max(100).optional(),
      lowOnly: z.boolean().optional(),
    }),
  )
  .output(
    pageSchema(
      z.object({
        variantId: z.string(),
        sku: z.string(),
        productName: z.string(),
        onHand: z.number().int(),
        reserved: z.number().int(),
        available: z.number().int(),
      }),
    ),
  )

/** Manual adjustment: signed delta; 400 if the result is negative. */
export const adminStockLevelsAdjust = adminProcedure("stock:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Adjust a variant's stock at one location by a signed delta.",
    }),
  )
  .input(
    z.object({
      variantPublicId: publicIdSchema,
      locationPublicId: publicIdSchema,
      delta: z
        .number()
        .int()
        .refine((n) => n !== 0, "fark sıfır olamaz"),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))

/**
 * Stock CSV import (`sku,location,on_hand`, at most 5000 rows): absolute on-hand per row; bad rows
 * come back with their line and reason while the valid rows are still written.
 */
export const adminStockLevelsImportCsv = adminProcedure("stock:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Set absolute on-hand stock from CSV text with columns sku,location,on_hand; per-line errors.",
    }),
  )
  .input(z.object({ csv: z.string().min(1).max(1_000_000) }))
  .output(
    z.object({
      total: z.number().int().nonnegative(),
      applied: z.number().int().nonnegative(),
      errors: z.array(z.object({ line: z.number().int().positive(), message: z.string() })),
    }),
  )

/** Per-channel stock settings; the low-stock threshold drives the storefront bucket. */
export const stockSettingsSchema = z.object({
  lowStockThreshold: z.number().int().min(0).max(10_000),
})

export const adminStockSettingsGet = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "Read the current channel's stock settings." }))
  .input(z.object({}))
  .output(stockSettingsSchema)

export const adminStockSettingsUpdate = adminProcedure("settings:write")
  .meta(agentTool({ risk: "write", summary: "Update the current channel's low-stock threshold." }))
  .input(stockSettingsSchema.partial())
  .output(stockSettingsSchema)

export const adminStock = {
  settings: { get: adminStockSettingsGet, update: adminStockSettingsUpdate },
  locations: { list: adminStockLocationsList, create: adminStockLocationsCreate },
  levels: {
    list: adminStockLevelsList,
    get: adminStockLevelsGet,
    adjust: adminStockLevelsAdjust,
    importCsv: adminStockLevelsImportCsv,
  },
}

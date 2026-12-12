import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// "Notify me when back in stock" built-in app: store-wide on/off flag (off by default) and how many
// shoppers wait per variant in the current channel. Subscriber addresses never leave the server here.

export const backInStockSettingsSchema = z.object({ enabled: z.boolean() })

export const adminBackInStockSettingsGet = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "Read whether back-in-stock alerts are enabled." }))
  .output(backInStockSettingsSchema)

export const adminBackInStockSettingsUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Turn back-in-stock alert sign-ups on or off for the whole store.",
    }),
  )
  .input(backInStockSettingsSchema)
  .output(backInStockSettingsSchema)

export const adminBackInStockDemand = adminProcedure("stock:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List out-of-stock variants with the most shoppers waiting for a restock alert.",
    }),
  )
  .input(z.object({ limit: z.number().int().min(1).max(100).default(50) }))
  .output(
    z.object({
      items: z.array(
        z.object({
          variantId: z.string(),
          productId: z.string(),
          sku: z.string(),
          name: z.string(),
          waiting: z.number().int(),
        }),
      ),
    }),
  )

export const adminBackInStock = {
  settings: { get: adminBackInStockSettingsGet, update: adminBackInStockSettingsUpdate },
  subscriptions: { demand: adminBackInStockDemand },
}

import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Per-channel cart settings: one reminder e-mail for an abandoned cart, off by default.

export const cartReminderSettingsSchema = z.object({
  enabled: z.boolean(),
  delayHours: z.number().int().min(1).max(168),
})

export const adminCartsReminderGet = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "Read the current channel's cart reminder settings." }))
  .input(z.object({}))
  .output(cartReminderSettingsSchema)

export const adminCartsReminderUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Turn the abandoned-cart reminder e-mail on or off for the current channel and set its delay in hours.",
    }),
  )
  .input(cartReminderSettingsSchema.partial())
  .output(cartReminderSettingsSchema)

/**
 * Read-only abandoned carts: active, non-empty, not in checkout, idle for the reminder delay
 * (whether or not reminders are on); most recently touched first. `total` is gross, in minor units.
 */
export const adminCartsAbandonedList = adminProcedure("customers:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "List the current channel's abandoned carts (idle for the reminder delay), newest first.",
    }),
  )
  .input(cursorInputSchema)
  .output(
    pageSchema(
      z.object({
        cartId: z.string(),
        email: z.string().nullable(),
        itemCount: z.number().int(),
        total: z.number().int(),
        currency: z.string(),
        updatedAt: z.number().int(),
        reminderSentAt: z.number().int().nullable(),
      }),
    ),
  )

export const adminCarts = {
  abandonedList: adminCartsAbandonedList,
  reminder: { get: adminCartsReminderGet, update: adminCartsReminderUpdate },
}

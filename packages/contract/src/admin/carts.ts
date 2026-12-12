import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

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

export const adminCarts = {
  reminder: { get: adminCartsReminderGet, update: adminCartsReminderUpdate },
}

import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"

// Admin channel surface: read-only list for the channel selector (channel writes come later).

const channelItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  defaultCurrency: z.string(),
  defaultLang: z.string(),
  isDefault: z.boolean(),
})

/** `admin.channels.list`: every channel, ordered by creation; the default channel is flagged. */
export const adminChannelsList = adminProcedure("channels:read").output(z.array(channelItemSchema))

export const adminChannels = { list: adminChannelsList }

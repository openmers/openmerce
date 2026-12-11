import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Favourites built-in app (09-built-in-apps/03-favori-listesi): store-wide on/off flag, off by default.

export const wishlistSettingsSchema = z.object({ enabled: z.boolean() })

export const adminWishlistSettingsGet = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "Read whether customer favourites are enabled." }))
  .output(wishlistSettingsSchema)

export const adminWishlistSettingsUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Turn customer favourites (wishlist) on or off for the whole store.",
    }),
  )
  .input(wishlistSettingsSchema)
  .output(wishlistSettingsSchema)

export const adminWishlist = {
  settings: { get: adminWishlistSettingsGet, update: adminWishlistSettingsUpdate },
}

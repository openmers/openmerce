import { lookupRedirect } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.redirect`: a storefront path's redirect target, or 404. Read session only. */
export const getCatalogRedirect = base.shop.catalog.redirect.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const found = await lookupRedirect(ctx, input.path)
  if (!found) throw new ORPCError("NOT_FOUND", { message: "yönlendirme bulunamadı" })
  return found
})

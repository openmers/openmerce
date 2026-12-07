import { getPromotion } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.promotions.get`: 404 if unknown. */
export const getPromotionRoute = base.admin.promotions.get.handler(async ({ input, context }) => {
  const promotion = await getPromotion(context.ctx, input.publicId)
  if (!promotion) throw new ORPCError("NOT_FOUND", { message: "promotion not found" })
  return promotion
})

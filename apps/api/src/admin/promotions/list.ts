import { listPromotions } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.promotions.list`: promotions linked to the request channel. */
export const listPromotionsRoute = base.admin.promotions.list.handler(({ input, context }) =>
  listPromotions(context.ctx, input),
)

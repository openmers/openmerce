import { getPrices, listNoPriceVariants, setPrices } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.prices.get`: a single `IN` query (via the PK). */
const getPricesRoute = base.admin.prices.get.handler(({ input, context }) =>
  getPrices(context.ctx, input),
)

/** `admin.prices.noPrice`: active variants without a row in the channel's default price list. */
const noPriceVariantsRoute = base.admin.prices.noPrice.handler(({ input, context }) =>
  listNoPriceVariants(context.ctx, input),
)

/** `admin.prices.set`: one result per entry; unknown list 404. */
const setPricesRoute = base.admin.prices.set.handler(({ input, context }) =>
  setPrices(context.ctx, input),
)

export const pricesRouter = {
  get: getPricesRoute,
  noPrice: noPriceVariantsRoute,
  set: setPricesRoute,
}

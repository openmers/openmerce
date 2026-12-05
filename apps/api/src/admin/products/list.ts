import { listProducts } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.products.list`: cursor-paginated normalized list; `products:read`. */
export const listProductsRoute = base.admin.products.list.handler(({ input, context }) =>
  listProducts(context.ctx, input),
)

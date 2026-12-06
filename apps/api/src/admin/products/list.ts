import { listProducts } from "@openmers/core"
import { base } from "../../orpc/base"
import { adminScope } from "../accessScope"

/** `admin.products.list`: cursor-paginated normalized list; `products:read`. */
export const listProductsRoute = base.admin.products.list.handler(async ({ input, context }) =>
  listProducts(context.ctx, { ...input, scope: await adminScope(context, "products") }),
)

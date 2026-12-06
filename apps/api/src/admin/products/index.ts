import { createProductRoute } from "./create"
import { createProductsRoute } from "./createMany"
import { deleteProductRoute } from "./delete"
import { deleteProductsRoute } from "./deleteMany"
import { getProductRoute } from "./get"
import { listProductsRoute } from "./list"
import { updateProductRoute } from "./update"
import { upsertProductsRoute } from "./upsertMany"
import { createVariantRoute } from "./variants/create"
import { removeVariantRoute } from "./variants/remove"
import { updateVariantRoute } from "./variants/update"

/** Admin catalog router: same shape as the contract (`contract.admin.products`). */
export const productsRouter = {
  list: listProductsRoute,
  get: getProductRoute,
  create: createProductRoute,
  createMany: createProductsRoute,
  upsertMany: upsertProductsRoute,
  update: updateProductRoute,
  delete: deleteProductRoute,
  deleteMany: deleteProductsRoute,
  variants: {
    create: createVariantRoute,
    update: updateVariantRoute,
    remove: removeVariantRoute,
  },
}

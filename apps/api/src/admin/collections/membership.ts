import {
  addCollectionProducts,
  removeCollectionProducts,
  setCollectionProducts,
} from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.collections.setProducts`: replaces manual membership for all variants of each product. */
export const setCollectionProductsRoute = base.admin.collections.setProducts.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId)
    const result = await setCollectionProducts(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

/** `admin.collections.addProducts`: adds products to the manual membership. */
export const addCollectionProductsRoute = base.admin.collections.addProducts.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId)
    const result = await addCollectionProducts(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

/** `admin.collections.removeProducts`: removes products from the manual membership. */
export const removeCollectionProductsRoute = base.admin.collections.removeProducts.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId)
    const result = await removeCollectionProducts(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

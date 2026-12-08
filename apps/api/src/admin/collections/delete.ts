import { deleteCollection } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.collections.delete`: soft delete; refuses a collection with live children. */
export const deleteCollectionRoute = base.admin.collections.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId)
    const deleted = await deleteCollection(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)

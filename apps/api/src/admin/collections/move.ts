import { moveCollection } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.collections.move`: re-parent/position; cycles and the depth cap are refused. */
export const moveCollectionRoute = base.admin.collections.move.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId)
    const moved = await moveCollection(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...moved }
  },
)

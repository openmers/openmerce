import { createCollection } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.collections.create`: linked to the caller's channel and the default channel. */
export const createCollectionRoute = base.admin.collections.create.handler(
  async ({ input, context }) => {
    const created = await createCollection(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...created }
  },
)

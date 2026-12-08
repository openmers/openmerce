import { listCollections } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.collections.list`: keyset page of the current channel's collections. */
export const listCollectionsRoute = base.admin.collections.list.handler(
  async ({ input, context }) => listCollections(context.ctx, input),
)

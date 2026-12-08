import { listPostTags } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.postTags.list`: keyset list of all blog tags. */
export const listPostTagsRoute = base.admin.postTags.list.handler(async ({ input, context }) =>
  listPostTags(context.ctx, input),
)

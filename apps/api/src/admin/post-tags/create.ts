import { createPostTag } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.postTags.create`: a global tag with translated names and slugs. */
export const createPostTagRoute = base.admin.postTags.create.handler(async ({ input, context }) => {
  const created = await createPostTag(context.ctx, input)
  return { ok: true as const, ...created }
})

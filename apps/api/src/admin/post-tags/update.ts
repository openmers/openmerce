import { updatePostTag } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.postTags.update`: versioned tag translation set. */
export const updatePostTagRoute = base.admin.postTags.update.handler(async ({ input, context }) => {
  const updated = await updatePostTag(context.ctx, input)
  return { ok: true as const, ...updated }
})

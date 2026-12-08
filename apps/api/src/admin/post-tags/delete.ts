import { deletePostTag } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.postTags.delete`: soft delete. */
export const deletePostTagRoute = base.admin.postTags.delete.handler(async ({ input, context }) => {
  const deleted = await deletePostTag(context.ctx, input)
  return { ok: true as const, ...deleted }
})

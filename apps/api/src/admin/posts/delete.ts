import { deletePost } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.posts.delete`: soft delete. */
export const deletePostRoute = base.admin.posts.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "posts", input.publicId)
    const deleted = await deletePost(context.ctx, input)
    return { ok: true as const, ...deleted }
  },
)

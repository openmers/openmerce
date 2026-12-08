import { updatePost } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.posts.update`: versioned patch of fields or translations. */
export const updatePostRoute = base.admin.posts.update.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "posts", input.publicId)
    const updated = await updatePost(context.ctx, input)
    return { ok: true as const, ...updated }
  },
)

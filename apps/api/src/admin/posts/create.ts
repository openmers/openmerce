import { createPost } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.posts.create`: linked to the caller's channel and the default channel. */
export const createPostRoute = base.admin.posts.create.handler(async ({ input, context }) => {
  const created = await createPost(context.ctx, input)
  return { ok: true as const, ...created }
})

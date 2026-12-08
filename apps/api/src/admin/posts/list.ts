import { listPosts } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.posts.list`: keyset list of the current channel's posts. */
export const listPostsRoute = base.admin.posts.list.handler(async ({ input, context }) =>
  listPosts(context.ctx, input),
)

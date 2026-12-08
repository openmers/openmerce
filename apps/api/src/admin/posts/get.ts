import { getPost } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.posts.get`: normalized read; unknown or out-of-policy post 404. */
export const getPostRoute = base.admin.posts.get.handler(async ({ input, context, procedure }) => {
  await assertRecordAccess(context, procedure, "posts", input.publicId)
  const post = await getPost(context.ctx, input.publicId)
  if (!post) throw new ORPCError("NOT_FOUND", { message: "post not found" })
  return post
})

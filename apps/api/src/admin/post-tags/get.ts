import { getPostTag } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.postTags.get`: one tag with translations; unknown tag 404. */
export const getPostTagRoute = base.admin.postTags.get.handler(async ({ input, context }) => {
  const tag = await getPostTag(context.ctx, input.publicId)
  if (!tag) throw new ORPCError("NOT_FOUND", { message: "tag not found" })
  return tag
})

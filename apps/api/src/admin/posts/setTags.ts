import { setPostTags } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.posts.setTags`: replaces the post's tag set; an empty list clears it. */
export const setPostTagsRoute = base.admin.posts.setTags.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "posts", input.publicId)
    const result = await setPostTags(context.ctx, input)
    return { ok: true as const, ...result }
  },
)

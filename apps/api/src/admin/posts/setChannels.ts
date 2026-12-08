import { setPostChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.posts.setChannels`: replaces the set; an empty list hides it everywhere. */
export const setPostChannelsRoute = base.admin.posts.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "posts", input.publicId, input.channelIds)
    const result = await setPostChannels(context.ctx, input)
    return { ok: true as const, ...result }
  },
)

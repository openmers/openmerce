import { setPageChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.pages.setChannels`: replaces the set; an empty list hides it everywhere. */
export const setPageChannelsRoute = base.admin.pages.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "pages", input.publicId, input.channelIds)
    const result = await setPageChannels(context.ctx, input)
    return { ok: true as const, ...result }
  },
)

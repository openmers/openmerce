import { setCollectionChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.collections.setChannels`: replaces the set; an empty list hides it everywhere. */
export const setCollectionChannelsRoute = base.admin.collections.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "collections", input.publicId, input.channelIds)
    const result = await setCollectionChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

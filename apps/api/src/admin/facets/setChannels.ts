import { setFacetChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.facets.setChannels`: replaces the set; an empty list makes it visible nowhere. */
export const setFacetChannelsRoute = base.admin.facets.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "facets", input.code, input.channelIds)
    const result = await setFacetChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

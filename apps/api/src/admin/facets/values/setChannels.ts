import { setFacetValueChannels } from "@openmers/core"
import { base } from "../../../orpc/base"
import { assertRecordAccess, facetValueKey } from "../../accessScope"

/** `admin.facets.values.setChannels`: replaces the set; empty hides it everywhere. */
export const setFacetValueChannelsRoute = base.admin.facets.values.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(
      context,
      procedure,
      "facetValues",
      facetValueKey(input.facetCode, input.code),
      input.channelIds,
    )
    const result = await setFacetValueChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

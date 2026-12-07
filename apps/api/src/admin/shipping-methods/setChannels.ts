import { setShippingMethodChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.shippingMethods.setChannels`: replaces the set; an empty list offers it nowhere. */
export const setShippingMethodChannelsRoute = base.admin.shippingMethods.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(
      context,
      procedure,
      "shippingMethods",
      input.publicId,
      input.channelIds,
    )
    const result = await setShippingMethodChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

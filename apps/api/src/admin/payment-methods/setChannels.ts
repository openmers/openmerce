import { setPaymentMethodChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.paymentMethods.setChannels`: replaces the set; an empty list offers it nowhere. */
export const setPaymentMethodChannelsRoute = base.admin.paymentMethods.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "paymentMethods", input.code, input.channelIds)
    const result = await setPaymentMethodChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)

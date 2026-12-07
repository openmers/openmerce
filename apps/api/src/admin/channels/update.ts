import { updateChannel } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { rethrowChannel, targetChannelOr404 } from "./lookup"

/** `admin.channels.update`: conditional on `version` (`settings_version`); 409 `CONFLICT` if stale. */
export const updateChannelRoute = base.admin.channels.update.handler(
  async ({ input, context, procedure }) => {
    const channel = targetChannelOr404(context, procedure, input.id)
    const { id, version, ...patch } = input
    let n = 0
    try {
      n = await updateChannel(context.platform, channel.id, patch, context.now, version)
    } catch (error) {
      rethrowChannel(error)
    }
    if (n === 0) throw new ORPCError("CONFLICT", { message: "kanal başkası tarafından değişti" })
    context.invalidateChannels()
    return { ok: true as const, id, version: version + 1 }
  },
)

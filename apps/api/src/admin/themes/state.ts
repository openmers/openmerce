import { themeState } from "@openmers/core"
import { base } from "../../orpc/base"
import { themeChannelId } from "./channel"

/** `admin.themes.state`: live build, rollback target and settings for one channel. */
export const themeStateRoute = base.admin.themes.state.handler(
  async ({ input, context, procedure }) => {
    const channelId = await themeChannelId(context, procedure, input.channelId)
    return themeState(context.ctx.platform, channelId)
  },
)

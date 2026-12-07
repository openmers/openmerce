import { rollback } from "@openmers/core"
import { base } from "../../orpc/base"
import { themeActor, themeChannelId } from "./channel"

/** `admin.themes.rollback`: one step back to the previous build. */
export const rollbackRoute = base.admin.themes.rollback.handler(
  async ({ input, context, procedure }) =>
    rollback(
      context.ctx.platform,
      {
        channelId: await themeChannelId(context, procedure, input.channelId),
        actor: themeActor(context),
        requestId: context.ctx.requestId,
      },
      context.ctx.now,
    ),
)

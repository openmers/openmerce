import { publishSettings } from "@openmers/core"
import { base } from "../../orpc/base"
import { themeActor, themeChannelId } from "./channel"

/** `admin.themes.publishSettings`: copies the draft over the published settings. */
export const publishSettingsRoute = base.admin.themes.publishSettings.handler(
  async ({ input, context, procedure }) =>
    publishSettings(
      context.ctx.platform,
      {
        channelId: await themeChannelId(context, procedure, input.channelId),
        themePublicId: input.themeId,
        expectedVersion: input.expectedVersion,
        actor: themeActor(context),
        requestId: context.ctx.requestId,
      },
      context.ctx.now,
    ),
)

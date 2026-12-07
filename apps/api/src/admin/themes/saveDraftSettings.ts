import { saveDraft } from "@openmers/core"
import { base } from "../../orpc/base"
import { themeActor, themeChannelId } from "./channel"

/** `admin.themes.saveDraftSettings`: draft only; published settings and the build stay live. */
export const saveDraftSettingsRoute = base.admin.themes.saveDraftSettings.handler(
  async ({ input, context, procedure }) =>
    saveDraft(
      context.ctx.platform,
      {
        channelId: await themeChannelId(context, procedure, input.channelId),
        themePublicId: input.themeId,
        settings: input.settings,
        expectedVersion: input.expectedVersion,
        actor: themeActor(context),
        requestId: context.ctx.requestId,
      },
      context.ctx.now,
    ),
)

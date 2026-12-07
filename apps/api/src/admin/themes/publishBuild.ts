import { publishBuild } from "@openmers/core"
import { base } from "../../orpc/base"
import { themeActor, themeChannelId } from "./channel"

/** `admin.themes.publishBuild`: conditional pointer swap to a ready build. */
export const publishBuildRoute = base.admin.themes.publishBuild.handler(
  async ({ input, context, procedure }) =>
    publishBuild(
      context.ctx.platform,
      {
        channelId: await themeChannelId(context, procedure, input.channelId),
        buildPublicId: input.buildId,
        expectedVersion: input.expectedVersion,
        actor: themeActor(context),
        requestId: context.ctx.requestId,
      },
      context.ctx.now,
    ),
)

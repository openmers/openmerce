import { resolveReturnSettings, updateReturnSettings } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.returns.settings.get`: the request channel's return settings (defaults when unset). */
const get = base.admin.returns.settings.get.handler(({ context }) =>
  resolveReturnSettings(context.platform.db, context.ctx.channel.id),
)

/** `admin.returns.settings.update`: partial write on the request channel; each key is audited. */
const update = base.admin.returns.settings.update.handler(async ({ input, context }) => {
  return updateReturnSettings(
    {
      platform: context.platform,
      channelId: context.ctx.channel.id,
      now: context.now,
      actor: context.ctx.actor,
    },
    input,
  )
})

export const returnsSettingsRouter = { get, update }

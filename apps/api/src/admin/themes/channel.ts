import { ensureDefaultTheme, type ThemeActor } from "@openmers/core"
import type { ApiContext } from "../../orpc/base"
import { channelOr404 } from "../channels/lookup"

/**
 * Channel internal id: the requested channel, or the request's channel when omitted. Channels
 * created before themes existed get the built-in theme here (idempotent).
 */
export async function themeChannelId(
  context: Pick<ApiContext, "snapshot" | "ctx">,
  publicId: string | undefined,
): Promise<number> {
  const channel = channelOr404(context, publicId ?? context.ctx.channel.publicId)
  await ensureDefaultTheme(context.ctx.platform, channel.publicId, context.ctx.now)
  return channel.id
}

/** Theme writes are attributed to the signed-in admin; the audit row keeps the request id. */
export function themeActor(context: Pick<ApiContext, "admin">): ThemeActor {
  return { type: "admin", id: context.admin?.id }
}

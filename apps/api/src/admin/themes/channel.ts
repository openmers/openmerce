import { ensureDefaultTheme, type ThemeActor } from "@openmers/core"
import type { ApiContext } from "../../rpc/base"
import type { Procedure } from "../accessScope"
import { targetChannelOr404 } from "../channels/lookup"

/**
 * Channel internal id: the requested channel, or the request's channel when omitted. Channels
 * created before themes existed get the built-in theme here (idempotent). The admin needs the
 * procedure's permission in that channel.
 */
export async function themeChannelId(
  context: Pick<ApiContext, "snapshot" | "ctx" | "admin" | "apiKey">,
  procedure: Procedure,
  publicId: string | undefined,
): Promise<number> {
  const channel = targetChannelOr404(context, procedure, publicId ?? context.ctx.channel.publicId)
  await ensureDefaultTheme(context.ctx.platform, channel.publicId, context.ctx.now)
  return channel.id
}

/** Theme writes are attributed to the signed-in admin or machine key; the audit row keeps the request id. */
export function themeActor(context: Pick<ApiContext, "admin" | "apiKey">): ThemeActor {
  if (context.apiKey) return { type: "apiKey", id: context.apiKey.id }
  return { type: "admin", id: context.admin?.id }
}

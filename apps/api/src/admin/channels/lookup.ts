import { RpcError } from "@openmers/contract"
import type { Channel } from "@openmers/core"
import type { ApiContext } from "../../rpc/base"
import { assertChannelAccess, type Procedure } from "../accessScope"

/** Channel by public id from the request's channel snapshot; 404 if unknown. */
export function channelOr404(context: Pick<ApiContext, "snapshot">, id: string): Channel {
  const channel = context.snapshot.channels.find((c) => c.publicId === id)
  if (!channel) throw new RpcError("NOT_FOUND", { message: "kanal bulunamadı" })
  return channel
}

/** `channelOr404` for routes that change the named channel: the procedure's permission must hold there. */
export function targetChannelOr404(
  context: Pick<ApiContext, "snapshot" | "admin" | "apiKey">,
  procedure: Procedure,
  id: string,
): Channel {
  const channel = channelOr404(context, id)
  assertChannelAccess(context, procedure, channel.id)
  return channel
}

/**
 * Kept for the one non-domain mapping: SQLite's unique-index message becomes a 409. Core
 * `ChannelError`s are translated by the base middleware like every other domain error.
 */
// shortcut: matches the SQLite/D1 message text, switch to a driver error code if a non-SQLite target lands.
export function rethrowChannel(error: unknown): never {
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    throw new RpcError("CONFLICT", { message: "alan adı zaten kullanılıyor" })
  }
  throw error
}

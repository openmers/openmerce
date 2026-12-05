import type { Channel } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import type { ApiContext } from "../../orpc/base"

/** Channel by public id from the request's channel snapshot; 404 if unknown. */
export function channelOr404(context: Pick<ApiContext, "snapshot">, id: string): Channel {
  const channel = context.snapshot.channels.find((c) => c.publicId === id)
  if (!channel) throw new ORPCError("NOT_FOUND", { message: "kanal bulunamadı" })
  return channel
}

/**
 * Kept for the one non-domain mapping: SQLite's unique-index message becomes a 409. Core
 * `ChannelError`s are translated by the base middleware like every other domain error.
 */
// shortcut: matches the SQLite/D1 message text, switch to a driver error code if a non-SQLite target lands.
export function rethrowChannel(error: unknown): never {
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    throw new ORPCError("CONFLICT", { message: "alan adı zaten kullanılıyor" })
  }
  throw error
}

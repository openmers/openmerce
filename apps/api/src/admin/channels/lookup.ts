import { type Channel, ChannelError } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import type { ApiContext } from "../../orpc/base"

/** Channel by public id from the request's channel snapshot; 404 if unknown. */
export function channelOr404(context: Pick<ApiContext, "snapshot">, id: string): Channel {
  const channel = context.snapshot.channels.find((c) => c.publicId === id)
  if (!channel) throw new ORPCError("NOT_FOUND", { message: "kanal bulunamadı" })
  return channel
}

/** Maps core channel validation and unique-index violations to typed codes; other errors are rethrown. */
export function rethrowChannel(error: unknown): never {
  if (error instanceof ChannelError && error.code === "INVALID_CHANNEL") {
    throw new ORPCError("INVALID_INPUT", { message: error.message })
  }
  // shortcut: matches the SQLite/D1 message text, switch to a driver error code if a non-SQLite target lands.
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    throw new ORPCError("CONFLICT", { message: "alan adı zaten kullanılıyor" })
  }
  throw error
}

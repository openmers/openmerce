import { findAgentSession } from "@openmers/core"
import type { Context } from "hono"
import { streamSSE } from "hono/streaming"
import { subscribe } from "../../features/agent/bus"
import type { RpcEnv } from "../../rpc/context"

type Session = { id: number; publicId: string; adminUserId: number }

/**
 * Live loop events of one session as SSE (`data:` = one JSON event); ends with `done`, immediately if no
 * loop is running. The stream stops when the client disconnects.
 */
export function streamEvents(c: Context<RpcEnv>, session: Session): Response {
  const abort = new AbortController()
  const live = subscribe(session.id, abort.signal)
  return streamSSE(c, async (stream) => {
    stream.onAbort(() => abort.abort())
    // Subscribed before the re-read, so a loop ending in between still delivers its `done`.
    const current = await findAgentSession(c.var.rpc.platform, {
      publicId: session.publicId,
      adminUserId: session.adminUserId,
    })
    if (current?.status !== "running") {
      live.stop()
      const status =
        current?.status === "error"
          ? "error"
          : current?.status === "awaiting_approval"
            ? "awaiting_approval"
            : "idle"
      await stream.writeSSE({ data: JSON.stringify({ type: "done", status }) })
      return
    }
    for await (const event of live.events) await stream.writeSSE({ data: JSON.stringify(event) })
  })
}

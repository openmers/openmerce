import {
  appendAgentMessage,
  appendAgentNote,
  createAgentSession,
  findAgentSession,
  listAgentMessages,
  listAgentSessions,
  listAgentToolCalls,
  lockAgentSession,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { subscribe } from "../../features/agent/bus"
import { sessionView, transcriptView } from "../../features/agent/runtime"
import { undoCheckpoint, undoLine } from "../../features/agent/undo"
import { base } from "../../orpc/base"
import { approve } from "./approve"
import { adminId, invokerFor, ownSession, startLoop } from "./support"

const status = base.admin.agent.status.handler(({ context }) =>
  context.agent ? { configured: true, model: context.agent.provider.model } : { configured: false },
)

const list = base.admin.agent.sessions.list.handler(async ({ context }) => {
  const rows = await listAgentSessions(context.platform, {
    adminUserId: adminId(context),
    channelId: context.ctx.channel.id,
    limit: 50,
  })
  return { items: rows.map(sessionView) }
})

const create = base.admin.agent.sessions.create.handler(async ({ input, context }) => {
  const id = await createAgentSession(
    context.platform,
    {
      adminUserId: adminId(context),
      channelId: context.ctx.channel.id,
      title: input.title ?? "New session",
      model: context.agent?.provider.model ?? null,
    },
    Date.now(),
  )
  return { id }
})

const get = base.admin.agent.sessions.get.handler(async ({ input, context }) => {
  const session = await ownSession(context, input.id)
  const [messages, calls] = await Promise.all([
    listAgentMessages(context.platform, session.id),
    listAgentToolCalls(context.platform, session.id),
  ])
  return { session: sessionView(session), ...transcriptView(messages, calls) }
})

const send = base.admin.agent.send.handler(async ({ input, context }) => {
  const agent = context.agent
  if (!agent) throw new ORPCError("CONFLICT", { message: "agent is not configured" })
  const session = await ownSession(context, input.sessionId)
  // A user message between a tool call and its result would break the provider history.
  if (session.status === "awaiting_approval") {
    throw new ORPCError("CONFLICT", { message: "approve or reject the pending action first" })
  }
  const held = { sessionId: session.id, token: crypto.randomUUID() }
  if (
    !(await lockAgentSession(context.platform, { id: session.id, token: held.token }, Date.now()))
  ) {
    throw new ORPCError("CONFLICT", { message: "the agent is already working in this session" })
  }
  const content = { role: "user", content: input.text }
  await appendAgentMessage(context.platform, held, { role: "user", content }, Date.now())
  startLoop(context, held, agent)
  return { ok: true as const }
})

const events = base.admin.agent.events.handler(async function* ({ input, context, signal }) {
  const session = await ownSession(context, input.sessionId)
  const live = subscribe(session.id, signal)
  // Subscribed before the re-read, so a loop ending in between still delivers its `done`.
  const current = await findAgentSession(context.platform, {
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
    yield { type: "done" as const, status }
    return
  }
  yield* live.events
})

const undo = base.admin.agent.undo.handler(async ({ input, context }) => {
  const session = await ownSession(context, input.sessionId)
  if (session.status === "running") {
    throw new ORPCError("CONFLICT", { message: "the agent is working in this session" })
  }
  // A note between a parked tool call and its result would break the provider history.
  if (session.status === "awaiting_approval") {
    throw new ORPCError("CONFLICT", { message: "approve or reject the pending action first" })
  }
  const now = Date.now()
  const result = await undoCheckpoint(
    context.platform,
    invokerFor(context),
    { sessionId: session.id, messageSeq: input.messageSeq },
    now,
  )
  if (result.undone + result.skipped.length > 0) {
    await appendAgentNote(
      context.platform,
      session.id,
      { content: { role: "assistant", content: undoLine(result) } },
      now,
    )
  }
  return result
})

export const agentRouter = {
  status,
  sessions: { list, create, get },
  send,
  events,
  undo,
  approve,
}

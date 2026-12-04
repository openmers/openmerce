import { contract } from "@openmers/contract"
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
import { createRouterClient, ORPCError } from "@orpc/server"
import { subscribe } from "../../features/agent/bus"
import { runLoop } from "../../features/agent/loop"
import { sessionView, transcriptView } from "../../features/agent/runtime"
import { agentTools, type Invoke } from "../../features/agent/tools/registry"
import { undoCheckpoint, undoLine } from "../../features/agent/undo"
import { type ApiContext, base } from "../../orpc/base"
import { router } from "../../router"

const tools = agentTools(contract.admin)

function adminId(context: ApiContext): number {
  if (!context.admin) throw new ORPCError("UNAUTHENTICATED")
  return context.admin.id
}

async function ownSession(context: ApiContext, publicId: string) {
  const session = await findAgentSession(context.platform, {
    publicId,
    adminUserId: adminId(context),
  })
  if (!session) throw new ORPCError("NOT_FOUND")
  return session
}

/**
 * Tool calls go through the real router with the sender's own request context, so the root middleware
 * re-checks the session and the procedure's permission on every call (§1). Response headers of these
 * background calls are dropped.
 */
function invokerFor(context: ApiContext): Invoke {
  const client = createRouterClient(router, { context: { ...context, resHeaders: new Headers() } })
  return (path, input) => {
    const fn = path.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], client)
    return (fn as (input: unknown) => Promise<unknown>)(input)
  }
}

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
  const held = { sessionId: session.id, token: crypto.randomUUID() }
  if (
    !(await lockAgentSession(context.platform, { id: session.id, token: held.token }, Date.now()))
  ) {
    throw new ORPCError("CONFLICT", { message: "the agent is already working in this session" })
  }
  const content = { role: "user", content: input.text }
  await appendAgentMessage(context.platform, held, { role: "user", content }, Date.now())
  // The loop outlives this request: the browser follows it via `events` and reloads with `sessions.get`.
  // shortcut: runs in this process; a crash leaves the session locked until the stale timeout, resume from
  // the job queue comes with write tools.
  void runLoop(
    {
      platform: context.platform,
      provider: agent.provider,
      tools,
      invoke: invokerFor(context),
      effort: agent.effort,
      now: Date.now,
      log: agent.log,
    },
    held,
  )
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
    yield { type: "done" as const, status: current?.status === "error" ? "error" : "idle" }
    return
  }
  yield* live.events
})

const undo = base.admin.agent.undo.handler(async ({ input, context }) => {
  const session = await ownSession(context, input.sessionId)
  if (session.status === "running") {
    throw new ORPCError("CONFLICT", { message: "the agent is working in this session" })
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
}

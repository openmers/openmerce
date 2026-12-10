import { contract } from "@openmers/contract"
import {
  appendAgentMessage,
  appendAgentNote,
  createAgentSession,
  listAgentMessages,
  listAgentSessions,
  listAgentToolCalls,
  lockAgentSession,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { sessionView, transcriptView } from "../../features/agent/runtime"
import { undoCheckpoint, undoLine } from "../../features/agent/undo"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { approve } from "./approve"
import { streamEvents } from "./events"
import { adminId, invokerFor, ownSession, startLoop } from "./support"

const agent = contract.admin.agent
const status = guardOf(agent.status)
const list = guardOf(agent.sessions.list)
const create = fromContract(agent.sessions.create)
const get = fromContract(agent.sessions.get)
const send = fromContract(agent.send)
const events = fromContract(agent.events)
const undo = fromContract(agent.undo)
const approveRoute = fromContract(agent.approve)

/**
 * Agent chat (`/rpc/admin/agent/*`): the loop runs on the server; the browser starts it with `send`,
 * follows it through `events` (SSE) and reloads persisted state with `sessions/get` on reconnect.
 */
export const agentRoutes = new Hono<RpcEnv>()
  .post("/status", status, (c) => {
    const runtime = c.var.rpc.agent
    const body: { configured: boolean; model?: string } = runtime
      ? { configured: true, model: runtime.provider.model }
      : { configured: false }
    return c.json(body, 200)
  })
  .post("/sessions/list", list, async (c) => {
    const rows = await listAgentSessions(c.var.rpc.platform, {
      adminUserId: adminId(c.var.rpc),
      channelId: c.var.rpc.ctx.channel.id,
      limit: 50,
    })
    return c.json({ items: rows.map(sessionView) }, 200)
  })
  .post("/sessions/create", create.guard, create.input, async (c) => {
    const context = c.var.rpc
    const id = await createAgentSession(
      context.platform,
      {
        adminUserId: adminId(context),
        channelId: context.ctx.channel.id,
        title: c.req.valid("json").title ?? "New session",
        model: context.agent?.provider.model ?? null,
      },
      Date.now(),
    )
    return c.json({ id }, 200)
  })
  .post("/sessions/get", get.guard, get.input, async (c) => {
    const context = c.var.rpc
    const session = await ownSession(context, c.req.valid("json").id)
    const [messages, calls] = await Promise.all([
      listAgentMessages(context.platform, session.id),
      listAgentToolCalls(context.platform, session.id),
    ])
    return c.json({ session: sessionView(session), ...transcriptView(messages, calls) }, 200)
  })
  .post("/send", send.guard, send.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const runtime = context.agent
    if (!runtime) throw new ORPCError("CONFLICT", { message: "agent is not configured" })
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
    startLoop(context, held, runtime)
    return c.json({ ok: true as const }, 200)
  })
  .post("/events", events.guard, events.input, async (c) => {
    const session = await ownSession(c.var.rpc, c.req.valid("json").sessionId)
    return streamEvents(c, session)
  })
  .post("/undo", undo.guard, undo.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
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
    return c.json(result, 200)
  })
  .post("/approve", approveRoute.guard, approveRoute.input, async (c) =>
    c.json(await approve(c.var.rpc, c.req.valid("json")), 200),
  )

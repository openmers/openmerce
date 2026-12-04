import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../platform"

export type AgentRole = "user" | "assistant" | "tool"
export type AgentRisk = "read" | "write" | "destructive" | "money" | "external"
export type AgentToolStatus = "running" | "done" | "failed"

export type AgentMessage = { seq: number; role: AgentRole; content: unknown; createdAt: number }

export type AgentToolCall = {
  messageSeq: number
  callId: string
  name: string
  input: string
  risk: AgentRisk
  status: string
  resultSummary: string | null
}

type P = Pick<Platform, "atomic" | "batch">
type Held = { sessionId: number; token: string }

export class AgentLockLost extends Error {
  constructor() {
    super("agent session lock lost")
    this.name = "AgentLockLost"
  }
}

const holds = (h: Held) =>
  sql`EXISTS (SELECT 1 FROM "agent_sessions" WHERE "id" = ${h.sessionId} AND "lock_token" = ${h.token})`

/**
 * Appends one provider message (stored verbatim, history is append-only) while the lock is held; also bumps
 * the session's `updated_at` so a live loop never looks stale. Returns the new `seq`.
 */
export async function appendAgentMessage(
  p: P,
  held: Held,
  msg: { role: AgentRole; content: unknown; usage?: unknown },
  now: number,
): Promise<number> {
  const usage = msg.usage === undefined ? null : JSON.stringify(msg.usage)
  const [n] = await p.atomic([
    sqlStatement(sql`INSERT INTO "agent_messages" ("session_id", "seq", "role", "content", "usage", "created_at")
      SELECT ${held.sessionId},
        (SELECT COALESCE(MAX("seq"), 0) + 1 FROM "agent_messages" WHERE "session_id" = ${held.sessionId}),
        ${msg.role}, ${JSON.stringify(msg.content)}, ${usage}, ${now}
      WHERE ${holds(held)}`),
    sqlStatement(sql`UPDATE "agent_sessions" SET "updated_at" = ${now}
      WHERE "id" = ${held.sessionId} AND "lock_token" = ${held.token}`),
  ])
  if (!n) throw new AgentLockLost()
  const [rows = []] = await p.batch([
    sqlStatement(
      sql`SELECT MAX("seq") AS "seq" FROM "agent_messages" WHERE "session_id" = ${held.sessionId}`,
    ),
  ])
  return Number(rows[0]?.seq)
}

export async function listAgentMessages(p: P, sessionId: number): Promise<AgentMessage[]> {
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT "seq", "role", "content", "created_at" FROM "agent_messages"
      WHERE "session_id" = ${sessionId} ORDER BY "seq"`),
  ])
  return rows.map((r) => ({
    seq: Number(r.seq),
    role: r.role as AgentRole,
    content: JSON.parse(String(r.content)) as unknown,
    createdAt: Number(r.created_at),
  }))
}

/** Records a tool call before it runs; `false` if this call id already exists (never run twice). */
export async function recordAgentToolCall(
  p: P,
  held: Held,
  call: { messageSeq: number; callId: string; name: string; input: string; risk: AgentRisk },
  now: number,
): Promise<boolean> {
  const [n] = await p.atomic([
    sqlStatement(sql`INSERT INTO "agent_tool_calls" ("session_id", "message_seq", "call_id", "name",
        "input", "risk", "status", "created_at", "updated_at")
      SELECT ${held.sessionId}, ${call.messageSeq}, ${call.callId}, ${call.name}, ${call.input},
        ${call.risk}, 'running', ${now}, ${now}
      WHERE ${holds(held)}
      ON CONFLICT ("session_id", "call_id") DO NOTHING`),
  ])
  return (n ?? 0) > 0
}

export async function finishAgentToolCall(
  p: P,
  held: Held,
  call: { callId: string; status: "done" | "failed"; resultSummary: string },
  now: number,
): Promise<void> {
  await p.atomic([
    sqlStatement(sql`UPDATE "agent_tool_calls"
      SET "status" = ${call.status}, "result_summary" = ${call.resultSummary}, "updated_at" = ${now}
      WHERE "session_id" = ${held.sessionId} AND "call_id" = ${call.callId}`),
  ])
}

export async function listAgentToolCalls(p: P, sessionId: number): Promise<AgentToolCall[]> {
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT "message_seq", "call_id", "name", "input", "risk", "status", "result_summary"
      FROM "agent_tool_calls" WHERE "session_id" = ${sessionId} ORDER BY "id"`),
  ])
  return rows.map((r) => ({
    messageSeq: Number(r.message_seq),
    callId: String(r.call_id),
    name: String(r.name),
    input: String(r.input),
    risk: r.risk as AgentRisk,
    status: String(r.status),
    resultSummary: r.result_summary === null ? null : String(r.result_summary),
  }))
}

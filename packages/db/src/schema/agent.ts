import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { adminUsers } from "./admin-auth"
import { channels } from "./channels"
import { createdAt, publicId, updatedAt } from "./columns"

// 07-istemciler/05-agentic-builder §10, step 1 (read-only agent): sessions, the append-only provider
// transcript and tool calls. Checkpoints, artifacts, missions and usage come with later steps.

export const agentSessionStatuses = ["idle", "running", "awaiting_approval", "error"] as const

export const agentSessions = sqliteTable(
  "agent_sessions",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    adminUserId: integer("admin_user_id")
      .notNull()
      .references(() => adminUsers.id),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    title: text("title").notNull(),
    status: text("status", { enum: agentSessionStatuses }).notNull(),
    model: text("model"),
    // Set while a loop runs; the conditional lock compares it (one loop per session).
    lockToken: text("lock_token"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("agent_sessions_public_id_uq").on(t.publicId),
    index("agent_sessions_admin_idx").on(t.adminUserId, t.updatedAt),
    check(
      "agent_sessions_status_ck",
      sql`${t.status} IN ('idle', 'running', 'awaiting_approval', 'error')`,
    ),
  ],
)

// `content` is the provider message exactly as sent/received (reasoning_content included); never edited.
export const agentMessages = sqliteTable(
  "agent_messages",
  {
    sessionId: integer("session_id")
      .notNull()
      .references(() => agentSessions.id),
    seq: integer("seq").notNull(),
    role: text("role", { enum: ["user", "assistant", "tool"] }).notNull(),
    content: text("content", { mode: "json" }).notNull(),
    usage: text("usage", { mode: "json" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.seq] }),
    check("agent_messages_role_ck", sql`${t.role} IN ('user', 'assistant', 'tool')`),
  ],
)

export const agentToolCallStatuses = [
  "pending_approval",
  "approved",
  "rejected",
  "running",
  "done",
  "failed",
] as const

export const agentToolCalls = sqliteTable(
  "agent_tool_calls",
  {
    id: integer("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => agentSessions.id),
    messageSeq: integer("message_seq").notNull(),
    // Provider tool call id; unique per session so a resumed loop never runs the same call twice.
    callId: text("call_id").notNull(),
    name: text("name").notNull(),
    input: text("input").notNull(),
    risk: text("risk", { enum: ["read", "write", "destructive", "money", "external"] }).notNull(),
    status: text("status", { enum: agentToolCallStatuses }).notNull(),
    resultSummary: text("result_summary"),
    // What the checkpoint undo needs to reverse this call (kind + ids + before-image); null = not undoable.
    undo: text("undo", { mode: "json" }),
    undoneAt: integer("undone_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("agent_tool_calls_call_uq").on(t.sessionId, t.callId),
    index("agent_tool_calls_message_idx").on(t.sessionId, t.messageSeq),
    check(
      "agent_tool_calls_risk_ck",
      sql`${t.risk} IN ('read', 'write', 'destructive', 'money', 'external')`,
    ),
    check(
      "agent_tool_calls_status_ck",
      sql`${t.status} IN ('pending_approval', 'approved', 'rejected', 'running', 'done', 'failed')`,
    ),
  ],
)

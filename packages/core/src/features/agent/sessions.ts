import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../platform"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"

export type AgentSessionStatus = "idle" | "running" | "awaiting_approval" | "error"

export type AgentSession = {
  id: number
  publicId: string
  adminUserId: number
  channelId: number
  title: string
  status: AgentSessionStatus
  model: string | null
  createdAt: number
  updatedAt: number
}

/** A running lock older than this is treated as abandoned (the process died mid-loop). */
export const AGENT_LOCK_STALE_MS = 10 * 60_000

type P = Pick<Platform, "atomic" | "batch">

const COLUMNS = sql`"id", "public_id", "admin_user_id", "channel_id", "title", "status", "model",
  "created_at", "updated_at"`

function toSession(r: Record<string, unknown>): AgentSession {
  return {
    id: Number(r.id),
    publicId: String(r.public_id),
    adminUserId: Number(r.admin_user_id),
    channelId: Number(r.channel_id),
    title: String(r.title),
    status: r.status as AgentSessionStatus,
    model: r.model === null ? null : String(r.model),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }
}

export async function createAgentSession(
  p: P,
  input: { adminUserId: number; channelId: number; title: string; model: string | null },
  now: number,
): Promise<string> {
  return insertWithPublicId(
    p,
    (publicId) => [
      sqlStatement(sql`INSERT INTO "agent_sessions" ("public_id", "admin_user_id", "channel_id",
        "title", "status", "model", "created_at", "updated_at")
        VALUES (${publicId}, ${input.adminUserId}, ${input.channelId}, ${input.title}, 'idle',
          ${input.model}, ${now}, ${now})`),
    ],
    { prefix: PUBLIC_ID_PREFIXES.agent_sessions },
  )
}

/** The admin's own sessions in a channel, most recently active first. */
export async function listAgentSessions(
  p: P,
  input: { adminUserId: number; channelId: number; limit: number },
): Promise<AgentSession[]> {
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT ${COLUMNS} FROM "agent_sessions"
      WHERE "admin_user_id" = ${input.adminUserId} AND "channel_id" = ${input.channelId}
      ORDER BY "updated_at" DESC, "id" DESC LIMIT ${input.limit}`),
  ])
  return rows.map(toSession)
}

/** Sessions belong to their admin: another admin's id reads as missing. */
export async function findAgentSession(
  p: P,
  input: { publicId: string; adminUserId: number },
): Promise<AgentSession | null> {
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT ${COLUMNS} FROM "agent_sessions"
      WHERE "public_id" = ${input.publicId} AND "admin_user_id" = ${input.adminUserId}`),
  ])
  const row = rows[0]
  return row ? toSession(row) : null
}

/** Conditional lock: wins only if no live loop holds the session. `false` = another loop is running. */
export async function lockAgentSession(
  p: P,
  input: { id: number; token: string },
  now: number,
): Promise<boolean> {
  const [n] = await p.atomic([
    sqlStatement(sql`UPDATE "agent_sessions"
      SET "status" = 'running', "lock_token" = ${input.token}, "updated_at" = ${now}
      WHERE "id" = ${input.id}
        AND ("status" != 'running' OR "updated_at" < ${now - AGENT_LOCK_STALE_MS})`),
  ])
  return (n ?? 0) > 0
}

/** Releases the lock (only by its holder) and records how the loop ended. */
export async function releaseAgentSession(
  p: P,
  input: { id: number; token: string; status: "idle" | "error" | "awaiting_approval" },
  now: number,
): Promise<void> {
  await p.atomic([
    sqlStatement(sql`UPDATE "agent_sessions"
      SET "status" = ${input.status}, "lock_token" = NULL, "updated_at" = ${now}
      WHERE "id" = ${input.id} AND "lock_token" = ${input.token}`),
  ])
}

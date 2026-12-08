// Test harness for the notify producer→event→handler chains. It builds a real SQLite platform from
// the fulfillment seed, so the producers and handlers run against actual tables and JSON payloads.

import type Database from "better-sqlite3"
import type { JobHandler, JobHandlers, OutboxJob } from "../../../jobs/types"
import type { Platform } from "../../../platform"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../../fulfillment/__testing__/seed"

export { NOW } from "../../fulfillment/__testing__/seed"

import { enqueueStatement } from "../../outbox"

export const ONE_DAY = 86_400_000

export function handlerFor(handlers: JobHandlers, topic: string): JobHandler {
  const handler = handlers[topic]
  if (!handler) throw new Error(`missing handler ${topic}`)
  return handler
}

export function one<T>(db: Database.Database, query: string, ...args: unknown[]): T {
  return db
    .prepare(query)
    .pluck()
    .get(...args) as T
}

export function run(db: Database.Database, query: string, ...args: unknown[]): number {
  return Number(db.prepare(query).run(...args).lastInsertRowid)
}

function rowToJob(row: Record<string, unknown>): OutboxJob {
  return {
    id: Number(row.id),
    publicId: String(row.public_id),
    kind: row.kind as OutboxJob["kind"],
    topic: String(row.event),
    payload: JSON.parse(String(row.payload)) as Record<string, unknown>,
    appInstallationId: row.app_installation_id == null ? null : Number(row.app_installation_id),
    attempts: Number(row.attempts),
  }
}

export function eventJob(db: Database.Database, event: string): OutboxJob {
  const row = db
    .prepare(
      `SELECT id, public_id, kind, event, payload, app_installation_id, attempts
       FROM outbox WHERE event = ? ORDER BY id DESC LIMIT 1`,
    )
    .get(event) as Record<string, unknown> | undefined
  if (!row) throw new Error(`missing event ${event}`)
  return rowToJob(row)
}

export function notifyJob(db: Database.Database): OutboxJob {
  const row = db
    .prepare(
      `SELECT id, public_id, kind, event, payload, app_installation_id, attempts
       FROM outbox WHERE kind = 'notify' ORDER BY id LIMIT 1`,
    )
    .get() as Record<string, unknown> | undefined
  if (!row) throw new Error("missing notify row")
  return rowToJob(row)
}

export function notifyCount(db: Database.Database, type: string): number {
  return one<number>(
    db,
    "SELECT count(*) FROM outbox WHERE kind = 'notify' AND json_extract(payload, '$.type') = ?",
    type,
  )
}

export function notifyRecipients(db: Database.Database, type: string): string[] {
  return db
    .prepare(
      `SELECT json_extract(payload, '$.recipient') FROM outbox
       WHERE kind = 'notify' AND json_extract(payload, '$.type') = ?`,
    )
    .pluck()
    .all(type) as string[]
}

export function enqueueOrderPlaced(
  platform: Pick<Platform, "db" | "atomic">,
  publicId: string,
  orderPublicId: string,
): Promise<number[]> {
  return platform.atomic([
    enqueueStatement(
      platform.db,
      {
        publicId,
        kind: "event",
        event: "order.placed",
        payload: { order: orderPublicId, reservation: "rsv_1", late: false },
      },
      NOW,
    ),
  ])
}

export function base(getDb: () => Database.Database) {
  const s = seed(getDb())
  const db = getDb()
  const platform = sqlitePlatform(db)
  const ctx = {
    platform,
    now: NOW,
    actor: { type: "admin" as const, id: 1, permissions: new Set<string>() },
    requestId: "req-1",
    channelId: s.channel,
  }
  const orderPublicId = one<string>(db, "SELECT public_id FROM orders WHERE id = ?", s.order)
  const linePublicId = one<string>(db, "SELECT public_id FROM order_lines WHERE id = ?", s.line)
  return { s, db, platform, ctx, orderPublicId, linePublicId }
}

/** A delivered physical fulfillment covering the seed line, for producer paths that need delivery. */
export function deliveredFulfillment(s: ReturnType<typeof seed>, db: Database.Database): string {
  const id = run(
    db,
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES ('ful_del', ?, ?, 'physical', 'delivered',
       'manual', ?, ?, ?)`,
    s.order,
    s.location,
    NOW - ONE_DAY,
    NOW,
    NOW,
  )
  run(
    db,
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
    id,
    s.line,
  )
  return "ful_del"
}

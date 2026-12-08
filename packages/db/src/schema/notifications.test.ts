import type Database from "better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { openMigratedDb } from "../testing/sqlite"

// 0033_notifications: real better-sqlite3 :memory:, foreign_keys=ON, fresh DB per test.
let db: Database.Database
beforeEach(() => {
  db = openMigratedDb()
})
afterEach(() => db.close())

const NOW = 1_700_000_000_000
const indexSql = (name: string) =>
  db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?").pluck().get(name) as
    | string
    | undefined
const run = (sql: string, ...args: unknown[]) => db.prepare(sql).run(...args).lastInsertRowid

const insertChannel = (code: string) =>
  run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', '["en"]', ?, ?)`,
    `chn_${code}`,
    code,
    NOW,
    NOW,
  )
const insertTemplate = (channelId: number | bigint, lang = "en", channel = "email") =>
  run(
    `INSERT INTO notification_templates (type, channel, sales_channel_id, lang, subject, body, created_at, updated_at)
     VALUES ('order_paid', ?, ?, ?, 'Subject', 'Body', ?, ?)`,
    channel,
    channelId,
    lang,
    NOW,
    NOW,
  )
const insertSetting = (channelId: number | bigint, channel = "email") =>
  run(
    `INSERT INTO notification_settings (sales_channel_id, type, channel, created_at, updated_at)
     VALUES (?, 'order_paid', ?, ?, ?)`,
    channelId,
    channel,
    NOW,
    NOW,
  )
const insertLog = (
  channelId: number | bigint,
  outbox = "evt_0000000001",
  status = "sent",
  channel = "email",
) =>
  run(
    `INSERT INTO notification_log (type, channel, sales_channel_id, recipient, status, outbox_public_id, created_at)
     VALUES ('order_paid', ?, ?, 'j***@example.test', ?, ?, ?)`,
    channel,
    channelId,
    status,
    outbox,
    NOW,
  )

describe("sqlite_master", () => {
  it("unique and listing indexes exist", () => {
    for (const idx of [
      "notification_templates_type_channel_uq",
      "notification_settings_type_channel_uq",
      "notification_log_outbox_uq",
    ]) {
      expect(indexSql(idx)).toMatch(/UNIQUE INDEX/)
    }
    expect(indexSql("notification_log_channel_created_idx")).toMatch(/INDEX/)
    expect(indexSql("notification_log_channel_created_idx")).not.toMatch(/UNIQUE/)
  })
})

describe("notification_templates", () => {
  it("unique per type/channel/sales channel/lang, channel checked, FK enforced", () => {
    const channelId = insertChannel("a")
    insertTemplate(channelId)
    expect(() => insertTemplate(channelId)).toThrow(/UNIQUE constraint failed/)
    insertTemplate(channelId, "tr")
    expect(() => insertTemplate(channelId, "en", "push")).toThrow(
      /notification_templates_channel_ck/,
    )
    expect(() => insertTemplate(999)).toThrow(/FOREIGN KEY constraint failed/)
  })
})

describe("notification_settings", () => {
  it("defaults enabled to true and is unique per sales channel/type/channel", () => {
    const channelId = insertChannel("b")
    const id = insertSetting(channelId)
    expect(
      db.prepare("SELECT enabled FROM notification_settings WHERE id = ?").pluck().get(id),
    ).toBe(1)
    expect(() => insertSetting(channelId)).toThrow(/UNIQUE constraint failed/)
    expect(() => insertSetting(channelId, "sms")).not.toThrow()
  })
})

describe("notification_log", () => {
  it("enforces one row per outbox id and checks status and channel", () => {
    const channelId = insertChannel("c")
    insertLog(channelId)
    expect(() => insertLog(channelId)).toThrow(/UNIQUE constraint failed/)
    insertLog(channelId, "evt_0000000002", "skipped_no_provider")
    expect(() => insertLog(channelId, "evt_0000000003", "queued")).toThrow(
      /notification_log_status_ck/,
    )
    expect(() => insertLog(channelId, "evt_0000000004", "sent", "push")).toThrow(
      /notification_log_channel_ck/,
    )
  })

  it("created_at is required", () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO notification_log (type, channel, sales_channel_id, recipient, status, outbox_public_id)
           VALUES ('order_paid', 'email', 1, 'x***@example.test', 'sent', 'evt_0000000009')`,
        )
        .run(),
    ).toThrow(/NOT NULL constraint failed: notification_log.created_at/)
  })
})

import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { MIGRATIONS_DIR, migrationFiles } from "@openmers/db/testing"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../app"
import { createNodePlatform, type NodePlatform } from "../platform/node"
import { openNodeSqlite } from "../platform/node/sqlite"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness(
  over: { brokenDb?: boolean; dropOutbox?: boolean; migrationFiles?: readonly string[] } = {},
) {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  if (over.dropOutbox) sqlite.write.exec("DROP TABLE outbox")
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const db = over.brokenDb
    ? ({ get: () => Promise.reject(new Error("db down")) } as never)
    : platform.db
  const app = createApp({
    platform: { ...platform, db } as NodePlatform,
    channels,
    now: () => NOW,
    authSecret: SECRET,
    migrationFiles: over.migrationFiles,
  })
  return { app }
}

describe("GET /healthz", () => {
  it("returns 200 { ok: true } with no-store and answers HEAD", async () => {
    const h = await harness()
    const res = await h.app.request(`http://${HOST}/healthz`)
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ ok: true })

    const head = await h.app.request(`http://${HOST}/healthz`, { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe("")
  })

  it("answers before channel resolution on an unknown host", async () => {
    const h = await harness()
    const res = await h.app.request("http://bilinmeyen.test/healthz")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it("returns 503 { ok: false } with no detail when the primary db fails", async () => {
    const h = await harness({ brokenDb: true })
    const res = await h.app.request(`http://${HOST}/healthz`)
    expect(res.status).toBe(503)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ ok: false })
  })
})

describe("GET /readyz", () => {
  it("returns 200 { ok: true } with no-store and answers HEAD when DB and outbox answer", async () => {
    const h = await harness()
    const res = await h.app.request(`http://${HOST}/readyz`)
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ ok: true })

    const head = await h.app.request(`http://${HOST}/readyz`, { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe("")
  })

  it("answers before channel resolution on an unknown host", async () => {
    const h = await harness()
    const res = await h.app.request("http://bilinmeyen.test/readyz")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it("returns 503 { ok: false } when the database check fails", async () => {
    const h = await harness({ brokenDb: true })
    const res = await h.app.request(`http://${HOST}/readyz`)
    expect(res.status).toBe(503)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ ok: false })
  })

  it("returns 503 { ok: false } when the outbox check fails", async () => {
    const h = await harness({ dropOutbox: true })
    const res = await h.app.request(`http://${HOST}/readyz`)
    expect(res.status).toBe(503)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ ok: false })
  })

  it("returns 200 when every migration file known to the build is applied", async () => {
    const h = await harness({ migrationFiles: migrationFiles(MIGRATIONS_DIR) })
    const res = await h.app.request(`http://${HOST}/readyz`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it("returns 503 when a migration file known to the build is not applied", async () => {
    const h = await harness({
      migrationFiles: [...migrationFiles(MIGRATIONS_DIR), "9999_pending.sql"],
    })
    const res = await h.app.request(`http://${HOST}/readyz`)
    expect(res.status).toBe(503)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.text()).toBe('{"ok":false}')
  })

  it("does not fail when the runtime cannot list migration files", async () => {
    const h = await harness({ migrationFiles: undefined })
    const res = await h.app.request(`http://${HOST}/readyz`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it("leaks no detail in the body when a check fails", async () => {
    const dbDown = await harness({ brokenDb: true })
    const dbRes = await dbDown.app.request(`http://${HOST}/readyz`)
    expect(await dbRes.text()).toBe('{"ok":false}')

    const outboxDown = await harness({ dropOutbox: true })
    const outboxRes = await outboxDown.app.request(`http://${HOST}/readyz`)
    expect(await outboxRes.text()).toBe('{"ok":false}')
  })
})

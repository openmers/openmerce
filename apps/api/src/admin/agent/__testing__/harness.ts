import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { expect } from "vitest"
import { createApp } from "../../../app"
import type { AgentRuntime } from "../../../features/agent/runtime"
import { createNodePlatform } from "../../../platform/node"
import { openNodeSqlite } from "../../../platform/node/sqlite"
import { servedByRpcApp } from "../../../rpc"

// biome-ignore lint/suspicious/noExplicitAny: loose JSON bodies keep the assertions short
export type Json = any

export const NOW = 1_700_000_000_000
export const HOST = "shop.test"
export const SECRET = "test-auth-secret-0123456789abcdef0123"
export const OWNER = { name: "Owner", email: "owner@example.com", password: "right-password-123" }

export const closers: (() => void)[] = []
export function closeAll() {
  for (const close of closers.splice(0)) close()
}

/** Real SQLite + migrations + default channel + signed-in owner; same pattern as the other API tests. */
export async function harness(agent?: AgentRuntime) {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  sqlite.write
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard','Standard',?,?)",
    )
    .run(NOW, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET, agent })
  let cookie = ""
  const call = async (path: string, input?: unknown) => {
    const hono = servedByRpcApp(["admin", ...path.split("/")])
    const res = await app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify(hono || input === undefined ? (input ?? {}) : { json: input }),
    })
    const set = res.headers.getSetCookie().find((c) => c.startsWith("om_a="))
    if (set) cookie = set.split(";")[0] ?? ""
    const parsed = (await res.json()) as { json?: Json } & Json
    return {
      status: res.status,
      body: res.status === 200 ? (hono ? parsed : parsed.json) : null,
    }
  }
  expect((await call("setup/create", OWNER)).status).toBe(200)
  expect((await call("auth/login", { email: OWNER.email, password: OWNER.password })).status).toBe(
    200,
  )
  return { call, sqlite, platform, app, cookie: () => cookie }
}

/** Polls the session view until the background loop releases the lock. */
export async function settle(
  call: (path: string, input?: unknown) => Promise<{ body: Json }>,
  id: string,
): Promise<Json> {
  for (let i = 0; i < 60; i += 1) {
    const view = (await call("agent/sessions/get", { id })).body
    if (view.session.status !== "running") return view
    await new Promise((r) => setTimeout(r, 20))
  }
  throw new Error("the agent session did not settle")
}

/** Second admin with exactly the given permissions (used for 403 and ownership tests). */
export async function addAdmin(
  sqlite: Awaited<ReturnType<typeof harness>>["sqlite"],
  admin: { code: string; email: string; password: string; permissions: string[] },
): Promise<void> {
  await createAdminUser(sqlite.write, {
    publicId: `adm_${admin.code}`,
    name: "Second",
    email: admin.email,
    password: admin.password,
    role: { code: admin.code, permissions: admin.permissions, channelId: 1 },
    now: NOW,
  })
}

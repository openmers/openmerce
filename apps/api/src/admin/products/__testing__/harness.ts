import {
  createChannelRegistry,
  createDefaultChannel,
  type EmailProvider,
  loadChannels,
  type Storage,
} from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, expect } from "vitest"
import { createApp } from "../../../app"
import { createNodePlatform } from "../../../platform/node"
import { openNodeSqlite } from "../../../platform/node/sqlite"

export const NOW = 1_700_000_000_000
export const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
export const OWNER = { name: "Sahip", email: "sahip@example.com", password: "dogru-parola-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

export type HarnessOptions = {
  notify?: { email?: EmailProvider; from?: string }
  storage?: Storage
}

/** Same pattern as `admin.test.ts`: real SQLite + migrations + default channel. */
export async function harness(options: HarnessOptions = {}) {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({
    sqlite,
    now: () => NOW,
    kek: "test-kek",
    storage: options.storage,
  })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({
    platform,
    channels,
    now: () => NOW,
    authSecret: SECRET,
    notify: options.notify,
  })
  const call = (path: string, input?: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  const setup = () =>
    sqlite.write
      .prepare(
        "INSERT OR IGNORE INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard','Standard',?,?)",
      )
      .run(NOW, NOW)
  return { app, platform, sqlite, call, setup }
}

export type H = Awaited<ReturnType<typeof harness>>

export const pair = (setCookie: string | undefined) => setCookie?.split(";")[0] ?? ""
export const cookieOf = (res: Response) =>
  res.headers.getSetCookie().find((c) => c.startsWith("om_a="))

export async function setupAndLogin(h: H): Promise<string> {
  expect((await h.call("setup/create", OWNER)).status).toBe(200)
  const res = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
  expect(res.status).toBe(200)
  return pair(cookieOf(res))
}

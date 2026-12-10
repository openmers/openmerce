import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { expect } from "vitest"
import { createApp } from "../../../app"
import { createNodePlatform } from "../../../platform/node"
import { openNodeSqlite } from "../../../platform/node/sqlite"

export const NOW = 1_700_000_000_000
export const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }
const STORE = { currency: "TRY", lang: "tr", timezone: "Europe/Istanbul", country: "TR" }

const closers: (() => void)[] = []

/** Closes every platform and file opened by `harness()`; call it from `afterEach`. */
export function closeHarnesses() {
  for (const close of closers.splice(0)) close()
}

export async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const call = (path: string, input?: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  return { app, sqlite, call }
}

export const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

export async function setupAndLogin(h: Awaited<ReturnType<typeof harness>>): Promise<string> {
  expect((await h.call("setup/create", { ...OWNER, store: STORE })).status).toBe(200)
  const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
  expect(login.status).toBe(200)
  return cookieOf(login)
}

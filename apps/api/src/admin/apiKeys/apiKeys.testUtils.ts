import {
  createChannelRegistry,
  createDefaultChannel,
  insertChannel,
  loadChannels,
} from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { expect } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { WHOLESALE } from "../__testing__/twoChannels"

export const NOW = 1_700_000_000_000
export const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

const closers: (() => void)[] = []
/** Closes every harness opened since the last call; run it in `afterEach`. */
export function closeHarnesses() {
  for (const close of closers.splice(0)) close()
}

export async function harness(now: () => number = () => NOW) {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  await insertChannel(platform, WHOLESALE, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now, authSecret: SECRET })
  const post = (path: string, input: unknown, headers: Record<string, string> = {}) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(input ?? {}),
    })
  const login = async (email: string, password: string) =>
    cookieOf(await post("auth/login", { email, password }))
  const loginOwner = async () => {
    expect((await post("setup/create", OWNER)).status).toBe(200)
    return login(OWNER.email, OWNER.password)
  }
  const client = (cookie?: string) => rpcTestClient(app, HOST, cookie).admin.apiKeys
  /** Issues a key as the owner and returns its plain value and public id. */
  const issue = async (cookie: string, permissions: string[], channelIds?: string[]) => {
    const res = await client(cookie).create.$post({
      json: { name: "ERP", permissions, channelIds },
    })
    expect(res.status).toBe(200)
    return (await res.json()) as { publicId: string; key: string }
  }
  return { sqlite, client, login, loginOwner, post, issue }
}

export const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

export const bearer = (key: string, extra: Record<string, string> = {}) => ({
  authorization: `Bearer ${key}`,
  ...extra,
})

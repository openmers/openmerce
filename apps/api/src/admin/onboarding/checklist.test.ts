import {
  CHANNEL_HEADER,
  createChannelRegistry,
  createDefaultChannel,
  loadChannels,
} from "@openmers/core"
import { createAdminUser, createChannel, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  await createChannel(platform, { publicId: "chn_side", code: "side", isDefault: false }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const post = (
    path: string,
    input?: unknown,
    cookie?: string,
    headers: Record<string, string> = {},
  ) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  const login = async (email = OWNER.email, password = OWNER.password) => {
    const res = await post("auth/login", { email, password })
    return res.headers
      .getSetCookie()
      .find((c) => c.startsWith("om_a="))
      ?.split(";")[0]
  }
  return { app, platform, sqlite, post, login }
}

type ChecklistBody = {
  steps: { key: string; done: boolean }[]
  pending: string[]
}

const byKey = (body: ChecklistBody) =>
  Object.fromEntries(body.steps.map((step) => [step.key, step.done]))

describe("admin.onboarding.checklist", () => {
  it("returns the channel checklist with the active channel's rows", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()

    const onboarding = rpcTestClient(h.app, HOST, cookie).admin.onboarding
    const main = (await (await onboarding.checklist.$post({ json: {} })).json()) as ChecklistBody
    expect(main.steps.map((step) => step.key)).toEqual([
      "payment_method",
      "shipping_method",
      "product",
      "tax",
      "price_list",
      "domain",
      "email",
    ])
    expect(byKey(main)).toMatchObject({
      payment_method: false,
      shipping_method: false,
      product: false,
      tax: true,
      price_list: false,
      domain: true,
      email: false,
    })
    expect(main.pending).toContain("payment_method")

    const sideOnboarding = rpcTestClient(h.app, HOST, cookie, {
      [CHANNEL_HEADER]: "side",
    }).admin.onboarding
    const side = (await (
      await sideOnboarding.checklist.$post({ json: {} })
    ).json()) as ChecklistBody
    expect(byKey(side).domain).toBe(false)
    expect(side.pending).toContain("domain")
  })

  it("answers 403 without settings:read", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    await h.login()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00005",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
    })
    const cookie = await h.login("n@example.com", "norole-password-1")
    const onboarding = rpcTestClient(h.app, HOST, cookie).admin.onboarding
    expect((await onboarding.checklist.$post({ json: {} })).status).toBe(403)
  })
})

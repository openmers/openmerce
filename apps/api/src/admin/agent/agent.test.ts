import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { fakeProvider } from "../../features/agent/__testing__/fakeProvider"
import type { AgentRuntime } from "../../features/agent/runtime"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

// biome-ignore lint/suspicious/noExplicitAny: loose JSON bodies keep the assertions short
type Json = any

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "right-password-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness(agent?: AgentRuntime) {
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
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET, agent })
  let cookie = ""
  const call = async (path: string, input?: unknown) => {
    const res = await app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
    const set = res.headers.getSetCookie().find((c) => c.startsWith("om_a="))
    if (set) cookie = set.split(";")[0] ?? ""
    return {
      status: res.status,
      body: res.status === 200 ? ((await res.json()) as { json: Json }).json : null,
    }
  }
  expect((await call("setup/create", OWNER)).status).toBe(200)
  expect((await call("auth/login", { email: OWNER.email, password: OWNER.password })).status).toBe(
    200,
  )
  return { call }
}

describe("admin agent endpoints", () => {
  it("reports not configured without an LLM endpoint and refuses to send", async () => {
    const { call } = await harness()
    expect((await call("agent/status")).body).toEqual({ configured: false })
    const { body } = await call("agent/sessions/create", {})
    expect((await call("agent/send", { sessionId: body.id, text: "hi" })).status).toBe(409)
  })

  it("runs a read tool through the real procedure; a second send while running is rejected", async () => {
    let open = () => {}
    const gate = new Promise<void>((resolve) => {
      open = resolve
    })
    const { provider } = fakeProvider(
      [
        { reasoning: "look", calls: [["products_list", '{"limit":5}']] },
        { text: "No products yet." },
      ],
      gate,
    )
    const { call } = await harness({ provider, effort: "high" })
    expect((await call("agent/status")).body).toEqual({ configured: true, model: "fake-model" })

    const { body: created } = await call("agent/sessions/create", { title: "Stock" })
    const id = created.id as string
    expect(id).toMatch(/^ags_/)
    expect((await call("agent/send", { sessionId: id, text: "what sells?" })).status).toBe(200)
    expect((await call("agent/send", { sessionId: id, text: "again" })).status).toBe(409)

    open()
    let view: Json
    for (let i = 0; i < 50; i += 1) {
      view = (await call("agent/sessions/get", { id })).body
      if (view.session.status !== "running") break
      await new Promise((r) => setTimeout(r, 20))
    }
    expect(view.session.status).toBe("idle")
    expect(view.messages.map((m: Json) => [m.role, m.text, m.reasoning])).toEqual([
      ["user", "what sells?", null],
      ["assistant", null, "look"],
      ["assistant", "No products yet.", null],
    ])
    expect(view.toolCalls).toMatchObject([
      { name: "products_list", status: "done", resultSummary: "0 rows" },
    ])
    expect((await call("agent/sessions/list")).body.items).toHaveLength(1)
    expect((await call("agent/sessions/get", { id: "ags_missing" })).status).toBe(404)
  })
})

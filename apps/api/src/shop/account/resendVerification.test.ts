import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const EMAIL = "ada@example.com"
const PASSWORD = "correct-password-1"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness() {
  const clock = { now: NOW }
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => clock.now, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => clock.now, authSecret: SECRET })
  const call = async (path: string, input: unknown) => {
    const res = await app.request(`http://${HOST}/rpc/shop/account/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    })
    return { status: res.status, json: await res.json() }
  }
  const mails = () =>
    sqlite.write
      .prepare("SELECT payload FROM outbox WHERE event = 'customer.verification_email'")
      .pluck()
      .all()
      .map((p) => JSON.parse(p as string) as { email: string; token: string })
  return { clock, call, mails }
}

describe("shop account auth/resendVerification", () => {
  it("queues a new link for an unverified account, at most once a minute", async () => {
    const h = await harness()
    await h.call("signUp", { email: EMAIL, password: PASSWORD })
    expect(h.mails()).toHaveLength(1)

    // Within the minute of the sign-up mail: same answer, nothing new.
    expect(await h.call("resendVerification", { email: EMAIL })).toEqual({
      status: 200,
      json: { ok: true },
    })
    expect(h.mails()).toHaveLength(1)

    h.clock.now += 60_000
    expect((await h.call("resendVerification", { email: "Ada@Example.com" })).status).toBe(200)
    const mails = h.mails()
    expect(mails).toHaveLength(2)
    expect(mails[1]?.email).toBe(EMAIL)

    // The new link verifies the account.
    expect((await h.call("verifyEmail", { token: mails[1]?.token })).status).toBe(200)
  })

  it("stops at the daily cap and starts again the next day", async () => {
    const h = await harness()
    await h.call("signUp", { email: EMAIL, password: PASSWORD })
    for (let i = 0; i < 6; i++) {
      h.clock.now += 60_000
      expect((await h.call("resendVerification", { email: EMAIL })).json).toEqual({ ok: true })
    }
    expect(h.mails()).toHaveLength(5)

    h.clock.now += 24 * 60 * 60 * 1000
    await h.call("resendVerification", { email: EMAIL })
    expect(h.mails()).toHaveLength(6)
  })

  it("answers an already verified address the same and sends nothing", async () => {
    const h = await harness()
    await h.call("signUp", { email: EMAIL, password: PASSWORD })
    const [first] = h.mails()
    expect((await h.call("verifyEmail", { token: first?.token })).status).toBe(200)

    h.clock.now += 60_000
    expect(await h.call("resendVerification", { email: EMAIL })).toEqual({
      status: 200,
      json: { ok: true },
    })
    expect(h.mails()).toHaveLength(1)
  })

  it("answers an unknown address the same and sends nothing", async () => {
    const h = await harness()
    expect(await h.call("resendVerification", { email: "nobody@example.com" })).toEqual({
      status: 200,
      json: { ok: true },
    })
    expect(h.mails()).toHaveLength(0)
  })

  it("rejects a malformed address", async () => {
    const h = await harness()
    expect((await h.call("resendVerification", { email: "not-an-email" })).status).toBe(400)
  })
})

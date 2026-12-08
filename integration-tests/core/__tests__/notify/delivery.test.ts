import {
  createNotifyHandlers,
  type EmailProvider,
  type JobHandler,
  requestPasswordReset,
} from "@openmers/core"
import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { seedChannel } from "../catalog/helpers"
import { testPlatform } from "../helpers"
import {
  fakeEmail,
  jobFromRow,
  NOW,
  need,
  outboxRows,
  type SentMessages,
  seedOrderPlaced,
} from "./helpers"

type Platform = ReturnType<typeof testPlatform>

async function seedNotify(conn: Database.Database, p: Platform) {
  const { event, channelId } = await seedOrderPlaced(conn)
  const place = need(createNotifyHandlers()["order.placed"], "order.placed handler")
  await place(event, { platform: p, now: NOW })
  const [row] = outboxRows(conn, "notify.send")
  return { notify: jobFromRow(need(row, "notify.send row")), channelId }
}

const logOf = (conn: Database.Database, outboxPublicId: string) =>
  conn
    .prepare(
      "SELECT status, recipient, provider_id, error FROM notification_log WHERE outbox_public_id = ?",
    )
    .get(outboxPublicId) as
    | { status: string; recipient: string; provider_id: string | null; error: string | null }
    | undefined

describeOnTargets("notify: delivery", (getDb) => {
  it("without a provider logs skipped_no_provider and succeeds", async () => {
    const p = testPlatform(getDb())
    const { notify } = await seedNotify(getDb(), p)
    const deliver = need(createNotifyHandlers()["notify.send"], "notify.send handler")
    await deliver(notify, { platform: p, now: NOW })
    expect(logOf(getDb(), notify.publicId)).toMatchObject({
      status: "skipped_no_provider",
      recipient: "a***@example.test",
      provider_id: null,
    })
  })

  it("a disabled setting sends nothing and writes no log", async () => {
    const p = testPlatform(getDb())
    const { notify, channelId } = await seedNotify(getDb(), p)
    getDb()
      .prepare(
        `INSERT INTO notification_settings (sales_channel_id, type, channel, enabled, created_at, updated_at)
         VALUES (?, 'order_placed', 'email', 0, ?, ?)`,
      )
      .run(channelId, NOW, NOW)
    const sent: SentMessages = []
    const deliver = need(
      createNotifyHandlers({ email: fakeEmail(sent) })["notify.send"],
      "notify.send handler",
    )
    await deliver(notify, { platform: p, now: NOW })
    expect(sent).toHaveLength(0)
    expect(logOf(getDb(), notify.publicId)).toBeUndefined()
  })

  it("a failing provider logs failed without the address or token, then a retry succeeds", async () => {
    const p = testPlatform(getDb())
    const { notify } = await seedNotify(getDb(), p)
    let calls = 0
    const provider: EmailProvider = {
      async send() {
        calls += 1
        if (calls === 1) throw new Error("SMTP rejected a@example.test token otk_secret")
        return { providerId: "provider_ok" }
      },
    }
    const deliver = need(
      createNotifyHandlers({ email: provider, from: "shop@example.test" })["notify.send"],
      "notify.send handler",
    )
    await expect(deliver(notify, { platform: p, now: NOW })).rejects.toThrow("SMTP rejected")
    const failed = logOf(getDb(), notify.publicId)
    expect(failed).toMatchObject({ status: "failed", provider_id: null })
    expect(failed?.error ?? "").not.toContain("a@example.test")
    expect(failed?.error ?? "").not.toContain("otk_secret")

    await deliver(notify, { platform: p, now: NOW })
    expect(calls).toBe(2)
    expect(logOf(getDb(), notify.publicId)).toMatchObject({
      status: "sent",
      provider_id: "provider_ok",
      recipient: "a***@example.test",
    })
  })

  it("password reset uses the default sales channel and never logs url or token", async () => {
    const p = testPlatform(getDb())
    await seedChannel(p)
    const email = "reset@example.test"
    getDb()
      .prepare("INSERT INTO users (name, email, created_at, updated_at) VALUES (?, ?, ?, ?)")
      .run("Reset", email, NOW, NOW)
    await requestPasswordReset(p, { email, resetUrl: "https://shop.test/reset" }, NOW)

    const [row] = outboxRows(getDb(), "customer.password_reset")
    const job = jobFromRow(need(row, "customer.password_reset row"))
    const sent: SentMessages = []
    const deliver = need(
      createNotifyHandlers({ email: fakeEmail(sent), from: "shop@example.test" })[
        "customer.password_reset"
      ] as JobHandler,
      "customer.password_reset handler",
    )
    await deliver(job, { platform: p, now: NOW })

    expect(sent).toHaveLength(1)
    expect(sent[0]?.to).toBe(email)
    expect(sent[0]?.text).toContain("https://shop.test/reset?token=")
    const log = logOf(getDb(), job.publicId)
    expect(log).toMatchObject({ status: "sent", recipient: "r***@example.test" })
    const raw = JSON.stringify(log)
    expect(raw).not.toContain(email)
    expect(raw).not.toContain("otk_")
    expect(raw).not.toContain("shop.test")
  })
})

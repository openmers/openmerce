import { createNotifyHandlers } from "@openmers/core"
import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import {
  fakeEmail,
  jobFromRow,
  NOW,
  need,
  outboxRows,
  type SentMessages,
  seedOrderPlaced,
} from "./helpers"

describeOnTargets("notify: order.placed", (getDb) => {
  it("processed twice enqueues one delivery row and sends once", async () => {
    const { s, event, orderPublicId } = await seedOrderPlaced(getDb())
    const sent: SentMessages = []
    const handlers = createNotifyHandlers({
      email: fakeEmail(sent),
      from: "shop@example.test",
    })
    const place = need(handlers["order.placed"], "order.placed handler")
    const deliver = need(handlers["notify.send"], "notify.send handler")
    const ctx = { platform: s.p, now: NOW }

    // The same event row delivered twice must not fan out twice.
    await place(event, ctx)
    await place(event, ctx)

    const rows = outboxRows(getDb(), "notify.send")
    expect(rows).toHaveLength(1)
    const notify = jobFromRow(need(rows[0], "notify.send row"))

    await deliver(notify, ctx)
    await deliver(notify, ctx)

    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      to: "a@example.test",
      idempotencyKey: notify.publicId,
    })
    const number = getDb()
      .prepare("SELECT number FROM orders WHERE public_id = ?")
      .pluck()
      .get(orderPublicId) as string
    expect(sent[0]?.subject).toContain(number)

    const log = getDb()
      .prepare(
        "SELECT status, recipient, provider_id FROM notification_log WHERE outbox_public_id = ?",
      )
      .get(notify.publicId) as { status: string; recipient: string; provider_id: string }
    expect(log.status).toBe("sent")
    expect(log.recipient).toBe("a***@example.test")
    expect(log.recipient).not.toContain("a@example.test")
  })

  it("renders in the order's language, not the channel default", async () => {
    const { s, event, channelId } = await seedOrderPlaced(getDb())
    getDb().prepare("UPDATE orders SET lang = 'tr'").run()
    getDb().prepare("UPDATE channels SET default_lang = 'en' WHERE id = ?").run(channelId)
    const sent: SentMessages = []
    const handlers = createNotifyHandlers({ email: fakeEmail(sent) })
    const ctx = { platform: s.p, now: NOW }
    await need(handlers["order.placed"], "order.placed handler")(event, ctx)
    const row = need(outboxRows(getDb(), "notify.send")[0], "notify.send row")
    await need(handlers["notify.send"], "notify.send handler")(jobFromRow(row), ctx)
    expect(sent[0]?.subject).toMatch(/[Ss]ipariş/)
  })

  it("an order without an e-mail recipient does nothing and succeeds", async () => {
    const { s, event, orderPublicId } = await seedOrderPlaced(getDb())
    getDb()
      .prepare(
        "UPDATE customers SET email = '', email_normalized = '' WHERE id = (SELECT customer_id FROM orders WHERE public_id = ?)",
      )
      .run(orderPublicId)
    const handlers = createNotifyHandlers()
    const place = need(handlers["order.placed"], "order.placed handler")
    await place(event, { platform: s.p, now: NOW })
    expect(outboxRows(getDb(), "notify.send")).toHaveLength(0)
  })
})

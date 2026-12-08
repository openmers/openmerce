import { createNotifyHandlers, markManualRefund } from "@openmers/core"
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

describeOnTargets("notify: refund.settled", (getDb) => {
  const refund = async (amount = 100) => {
    const seeded = await seedOrderPlaced(getDb())
    const payment = getDb()
      .prepare("SELECT public_id FROM payments ORDER BY id LIMIT 1")
      .pluck()
      .get() as string
    await markManualRefund({ platform: seeded.s.p, now: NOW }, { paymentPublicId: payment, amount })
    const number = getDb()
      .prepare("SELECT number FROM orders WHERE public_id = ?")
      .pluck()
      .get(seeded.orderPublicId) as string
    const [row] = outboxRows(getDb(), "refund.settled")
    return {
      ...seeded,
      number,
      refundId: Number(getDb().prepare("SELECT id FROM refunds ORDER BY id LIMIT 1").pluck().get()),
      event: jobFromRow(need(row, "refund.settled row")),
    }
  }

  it("processed twice enqueues one delivery row, sends once and shows number and amount", async () => {
    const r = await refund(100)
    const sent: SentMessages = []
    const handlers = createNotifyHandlers({ email: fakeEmail(sent), from: "shop@example.test" })
    const ctx = { platform: r.s.p, now: NOW }
    const settle = need(handlers["refund.settled"], "refund.settled handler")

    await settle(r.event, ctx)
    await settle(r.event, ctx)

    const rows = outboxRows(getDb(), "notify.send")
    expect(rows).toHaveLength(1)
    const notify = jobFromRow(need(rows[0], "notify.send row"))
    const deliver = need(handlers["notify.send"], "notify.send handler")
    await deliver(notify, ctx)
    await deliver(notify, ctx)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.subject).toContain(r.number)
    expect(sent[0]?.text).toContain("1.00")
    expect(sent[0]?.html).toContain("1.00")
  })

  it("a failed refund does not notify the customer", async () => {
    const r = await refund(100)
    getDb().prepare("UPDATE refunds SET state = 'failed' WHERE id = ?").run(r.refundId)
    const handlers = createNotifyHandlers()
    await need(handlers["refund.settled"], "refund.settled handler")(r.event, {
      platform: r.s.p,
      now: NOW,
    })
    expect(outboxRows(getDb(), "notify.send")).toHaveLength(0)
  })
})

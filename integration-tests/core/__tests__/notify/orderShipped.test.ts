import { createNotifyHandlers, markShipped, type Platform } from "@openmers/core"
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

describeOnTargets("notify: fulfillment.shipped", (getDb) => {
  /** Writes a physical fulfillment for the settled order then marks it shipped. */
  const ship = async () => {
    const seeded = await seedOrderPlaced(getDb())
    const db = getDb()
    const orderRow = db
      .prepare("SELECT id, number FROM orders WHERE public_id = ?")
      .get(seeded.orderPublicId) as { id: number; number: string }
    const lineId = Number(
      db
        .prepare("SELECT id FROM order_lines WHERE order_id = ? ORDER BY id")
        .pluck()
        .get(orderRow.id),
    )
    const fulfillmentPublicId = "ful_TEST0001"
    const fulfillmentId = Number(
      db
        .prepare(
          `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
             carrier, tracking_number, tracking_url_template, delivered_at, created_at, updated_at)
           VALUES (?, ?, NULL, 'physical', 'pending', 'manual', 'DHL', 'T-1', NULL, NULL, ?, ?)`,
        )
        .run(fulfillmentPublicId, orderRow.id, NOW, NOW).lastInsertRowid,
    )
    db.prepare(
      "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 1)",
    ).run(fulfillmentId, lineId)
    expect(outboxRows(getDb(), "fulfillment.shipped")).toHaveLength(0)
    const channelId = Number(
      db.prepare("SELECT channel_id FROM orders WHERE id = ?").pluck().get(orderRow.id),
    )
    await markShipped(
      {
        platform: seeded.s.p,
        channelId,
        actor: { type: "admin", id: undefined, permissions: new Set() },
        now: NOW,
        requestId: "req_test",
      },
      { fulfillmentPublicId },
    )
    const [row] = outboxRows(getDb(), "fulfillment.shipped")
    return {
      ...seeded,
      number: orderRow.number,
      fulfillmentPublicId,
      event: jobFromRow(need(row, "fulfillment.shipped row")),
    }
  }

  const deliver = async (
    handlers: ReturnType<typeof createNotifyHandlers>,
    event: ReturnType<typeof jobFromRow>,
    platform: Platform,
  ) => {
    const ctx = { platform, now: NOW }
    const shipHandler = need(handlers["fulfillment.shipped"], "fulfillment.shipped handler")
    await shipHandler(event, ctx)
    await shipHandler(event, ctx)
    const rows = outboxRows(getDb(), "notify.send")
    expect(rows).toHaveLength(1)
    const notify = jobFromRow(need(rows[0], "notify.send row"))
    const deliverHandler = need(handlers["notify.send"], "notify.send handler")
    await deliverHandler(notify, ctx)
    await deliverHandler(notify, ctx)
  }

  it("processed twice enqueues one delivery row, sends once and links a safe tracking url", async () => {
    const s = await ship()
    getDb()
      .prepare("UPDATE fulfillments SET tracking_url_template = ? WHERE public_id = ?")
      .run("https://track.example/{tracking_number}", s.fulfillmentPublicId)
    const sent: SentMessages = []
    const handlers = createNotifyHandlers({ email: fakeEmail(sent), from: "shop@example.test" })
    await deliver(handlers, s.event, s.s.p)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.subject).toContain(s.number)
    expect(sent[0]?.html).toContain('href="https://track.example/T-1"')
    expect(sent[0]?.text).toContain("T-1")
  })

  it("an unsafe tracking url is not rendered as a link", async () => {
    const s = await ship()
    getDb()
      .prepare("UPDATE fulfillments SET tracking_url_template = ? WHERE public_id = ?")
      .run("javascript:alert(1)", s.fulfillmentPublicId)
    const sent: SentMessages = []
    const handlers = createNotifyHandlers({ email: fakeEmail(sent) })
    await deliver(handlers, s.event, s.s.p)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.html).not.toContain("javascript:")
    expect(sent[0]?.html).not.toContain("alert(1)")
    expect(sent[0]?.text).not.toContain("javascript:")
  })

  it("a digital fulfillment is not a shipping notice", async () => {
    const s = await ship()
    getDb()
      .prepare("UPDATE fulfillments SET kind = 'digital' WHERE public_id = ?")
      .run(s.fulfillmentPublicId)
    const handlers = createNotifyHandlers()
    await need(handlers["fulfillment.shipped"], "fulfillment.shipped handler")(s.event, {
      platform: s.s.p,
      now: NOW,
    })
    expect(outboxRows(getDb(), "notify.send")).toHaveLength(0)
  })
})

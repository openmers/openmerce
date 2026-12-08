import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { markDelivered, markShipped } from "../../fulfillment"
import {
  base,
  eventJob,
  handlerFor,
  NOW,
  notifyCount,
  notifyJob,
  run,
} from "../__testing__/notifyHarness"
import { createDeliveryHandler } from "./delivery"
import { createNotifyHandlers } from "./index"

describeOnTargets("order_delivered", (getDb) => {
  it("the producer event sends one e-mail and nothing on a retry", async () => {
    const { s, db, platform, ctx } = base(getDb)
    const id = run(
      db,
      `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
         created_at, updated_at) VALUES ('ful_ship', ?, ?, 'physical', 'pending', 'manual', ?, ?)`,
      s.order,
      s.location,
      NOW,
      NOW,
    )
    run(
      db,
      "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
      id,
      s.line,
    )
    await markShipped(ctx, { fulfillmentPublicId: "ful_ship" })
    await markDelivered(ctx, { fulfillmentPublicId: "ful_ship" })

    const handlers = createNotifyHandlers()
    const job = eventJob(db, "fulfillment.delivered")
    await handlerFor(handlers, "fulfillment.delivered")(job, { platform, now: NOW })
    await handlerFor(handlers, "fulfillment.delivered")(job, { platform, now: NOW })
    expect(notifyCount(db, "order_delivered")).toBe(1)

    let sends = 0
    const deliver = createDeliveryHandler({
      email: {
        send: async () => {
          sends += 1
          return { providerId: `p-${sends}` }
        },
      },
    })
    const notify = notifyJob(db)
    await deliver(notify, { platform, now: NOW })
    await deliver(notify, { platform, now: NOW })
    expect(sends).toBe(1)
  })

  it("a disabled type is not delivered", async () => {
    const { s, db, platform, ctx } = base(getDb)
    const id = run(
      db,
      `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
         created_at, updated_at) VALUES ('ful_ship2', ?, ?, 'physical', 'pending', 'manual', ?, ?)`,
      s.order,
      s.location,
      NOW,
      NOW,
    )
    run(
      db,
      "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
      id,
      s.line,
    )
    await markShipped(ctx, { fulfillmentPublicId: "ful_ship2" })
    await markDelivered(ctx, { fulfillmentPublicId: "ful_ship2" })
    const handlers = createNotifyHandlers()
    await handlerFor(handlers, "fulfillment.delivered")(eventJob(db, "fulfillment.delivered"), {
      platform,
      now: NOW,
    })
    run(
      db,
      `INSERT INTO notification_settings (sales_channel_id, type, channel, enabled, created_at, updated_at)
       VALUES (?, 'order_delivered', 'email', 0, ?, ?)`,
      s.channel,
      NOW,
      NOW,
    )

    let sends = 0
    const deliver = createDeliveryHandler({
      email: {
        send: async () => {
          sends += 1
          return { providerId: "p" }
        },
      },
    })
    await deliver(notifyJob(db), { platform, now: NOW })
    expect(sends).toBe(0)
  })
})

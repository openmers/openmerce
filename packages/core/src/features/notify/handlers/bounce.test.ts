import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { applyBounce } from "../../customers"
import {
  base,
  enqueueOrderPlaced,
  eventJob,
  handlerFor,
  NOW,
  notifyJob,
  one,
} from "../__testing__/notifyHarness"
import { createDeliveryHandler } from "./delivery"
import { createNotifyHandlers } from "./index"

describeOnTargets("hard bounce", (getDb) => {
  it("a bounced customer address gets no further mail; others still do", async () => {
    const { db, platform, ctx, orderPublicId } = base(getDb)
    await enqueueOrderPlaced(platform, "evt_bounce", orderPublicId)
    await handlerFor(createNotifyHandlers(), "order.placed")(eventJob(db, "order.placed"), {
      platform,
      now: NOW,
    })
    const job = notifyJob(db)
    const recipient = String(job.payload.recipient)

    let sends = 0
    const deliver = createDeliveryHandler({
      email: {
        send: async () => {
          sends += 1
          return { providerId: "p" }
        },
      },
    })
    expect(await applyBounce(ctx, recipient.toUpperCase(), "550 no such user")).toBe(true)
    await deliver(job, { platform, now: NOW })
    expect(sends).toBe(0)
    expect(one(db, "SELECT count(*) FROM notification_log")).toBe(0)

    db.prepare("UPDATE customers SET email_bounced_at = NULL").run()
    await deliver(job, { platform, now: NOW })
    expect(sends).toBe(1)
  })
})

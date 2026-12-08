import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { approveReturn, requestReturn } from "../../fulfillment/returns"
import {
  base,
  deliveredFulfillment,
  eventJob,
  handlerFor,
  NOW,
  notifyCount,
  one,
  run,
} from "../__testing__/notifyHarness"
import { createNotifyHandlers } from "./index"

describeOnTargets("return_approved", (getDb) => {
  it("manual approval sends one row, a retry adds nothing", async () => {
    const { s, db, platform, ctx } = base(getDb)
    deliveredFulfillment(s, db)
    run(
      db,
      `INSERT INTO returns (public_id, order_id, lines, state, kind, created_at, updated_at)
       VALUES ('ret_1', ?, ?, 'requested', 'other', ?, ?)`,
      s.order,
      JSON.stringify([{ order_line_id: s.line, quantity: 2, restockable: true }]),
      NOW,
      NOW,
    )
    await approveReturn(ctx, { returnPublicId: "ret_1" })

    const handlers = createNotifyHandlers()
    const job = eventJob(db, "return.approved")
    await handlerFor(handlers, "return.approved")(job, { platform, now: NOW })
    await handlerFor(handlers, "return.approved")(job, { platform, now: NOW })
    expect(notifyCount(db, "return_approved")).toBe(1)
  })

  it("auto-approve emits the event through the real request path", async () => {
    const { s, db, platform, ctx, orderPublicId, linePublicId } = base(getDb)
    deliveredFulfillment(s, db)
    run(
      db,
      `INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at)
       VALUES ('channel', ?, 'returns.autoApprove', 'true', ?, ?)`,
      s.channel,
      NOW,
      NOW,
    )
    await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
      byMerchant: true,
    })
    expect(one<number>(db, "SELECT count(*) FROM returns WHERE state = 'approved'")).toBe(1)

    const handlers = createNotifyHandlers()
    const job = eventJob(db, "return.approved")
    await handlerFor(handlers, "return.approved")(job, { platform, now: NOW })
    await handlerFor(handlers, "return.approved")(job, { platform, now: NOW })
    expect(notifyCount(db, "return_approved")).toBe(1)
  })
})

import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { rejectReturn } from "../../fulfillment/returns"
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
import { renderTemplate } from "../template/engine"
import { buildReturnRejectedData, defaultTemplates, returnRejectedType } from "../types"
import { createNotifyHandlers } from "./index"

function requestedReturn(db: Database.Database, order: number, line: number) {
  run(
    db,
    `INSERT INTO returns (public_id, order_id, lines, state, kind, created_at, updated_at)
     VALUES ('ret_1', ?, ?, 'requested', 'other', ?, ?)`,
    order,
    JSON.stringify([{ order_line_id: line, quantity: 2, restockable: true }]),
    NOW,
    NOW,
  )
}

describeOnTargets("return_rejected", (getDb) => {
  it("rejection writes one event and one notify row, a retry adds nothing", async () => {
    const { s, db, platform, ctx } = base(getDb)
    deliveredFulfillment(s, db)
    requestedReturn(db, s.order, s.line)
    await rejectReturn(ctx, { returnPublicId: "ret_1" })
    expect(one<number>(db, "SELECT count(*) FROM outbox WHERE event = 'return.rejected'")).toBe(1)

    const handlers = createNotifyHandlers()
    const job = eventJob(db, "return.rejected")
    await handlerFor(handlers, "return.rejected")(job, { platform, now: NOW })
    await handlerFor(handlers, "return.rejected")(job, { platform, now: NOW })
    expect(notifyCount(db, "return_rejected")).toBe(1)
  })

  it("sends nothing when the order has no customer e-mail", async () => {
    const { s, db, platform, ctx } = base(getDb)
    deliveredFulfillment(s, db)
    requestedReturn(db, s.order, s.line)
    run(
      db,
      "UPDATE customers SET email = '' WHERE id = (SELECT customer_id FROM orders WHERE id = ?)",
      s.order,
    )
    await rejectReturn(ctx, { returnPublicId: "ret_1" })
    const job = eventJob(db, "return.rejected")
    await handlerFor(createNotifyHandlers(), "return.rejected")(job, { platform, now: NOW })
    expect(notifyCount(db, "return_rejected")).toBe(0)
  })
})

describe("return_rejected templates", () => {
  const line = { name: "Mug", quantity: 1 }

  it("omits the reason block when no reason is given", () => {
    const data = buildReturnRejectedData({ number: "ORD-1", customerName: "Ada", lines: [line] })
    expect(data).not.toHaveProperty("rejectionReason")
    const html = renderTemplate(defaultTemplates(returnRejectedType, "en").html, data, "html")
    expect(html).not.toContain("Reason")
  })

  it("escapes the reason in html", () => {
    const data = buildReturnRejectedData({
      number: "ORD-1",
      customerName: "Ada",
      lines: [line],
      rejectionReason: " <b>used</b> ",
    })
    const html = renderTemplate(defaultTemplates(returnRejectedType, "en").html, data, "html")
    expect(html).toContain("Reason: &lt;b&gt;used&lt;/b&gt;")
  })
})

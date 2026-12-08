import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../__testing__/seed"
import { requestReturn } from "./requestReturn"
import { resolveReturnSettings, updateReturnSettings } from "./settings"

const DAY = 86_400_000

function setup(getDb: () => Database.Database, deliveredDaysAgo = 1) {
  const s = seed(getDb())
  const db = getDb()
  const fulfillment = s.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES ('ful_1', ?, ?, 'physical', 'delivered',
       'manual', ?, ?, ?)`,
    s.order,
    s.location,
    NOW - deliveredDaysAgo * DAY,
    NOW,
    NOW,
  )
  s.run(
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
    fulfillment,
    s.line,
  )
  const platform = sqlitePlatform(db)
  const ctx = {
    platform,
    now: NOW,
    actor: { type: "admin" as const, id: 1, permissions: new Set<string>() },
    requestId: "req-1",
    channelId: s.channel,
  }
  const one = <T>(query: string, ...args: unknown[]) =>
    db
      .prepare(query)
      .pluck()
      .get(...args) as T
  const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
  const linePublicId = one<string>("SELECT public_id FROM order_lines WHERE id = ?", s.line)
  return { s, db, ctx, one, orderPublicId, linePublicId }
}

describeOnTargets("return settings", (getDb) => {
  it("falls back to the defaults when nothing is stored", async () => {
    const { ctx } = setup(getDb)
    expect(await resolveReturnSettings(ctx.platform.db, ctx.channelId)).toEqual({
      maxDays: 14,
      description: "",
      customerCanRequest: true,
      autoApprove: false,
    })
  })

  it("refuses a customer request when customerCanRequest is off", async () => {
    const { ctx, orderPublicId, linePublicId } = setup(getDb)
    await updateReturnSettings(ctx, { customerCanRequest: false })
    await expect(
      requestReturn(ctx, {
        orderPublicId,
        customerId: 1,
        lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
        kind: "other",
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_RETURNS_DISABLED" })
  })

  it("honours the store window for other kinds once maxDays is stored", async () => {
    const { ctx, orderPublicId, linePublicId } = setup(getDb, 3)
    await updateReturnSettings(ctx, { maxDays: 2 })
    await expect(
      requestReturn(ctx, {
        orderPublicId,
        lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
        kind: "other",
      }),
    ).rejects.toMatchObject({ code: "WINDOW_CLOSED" })
  })

  it("never shortens the legal withdrawal window", async () => {
    const { ctx, orderPublicId, linePublicId } = setup(getDb, 10)
    await updateReturnSettings(ctx, { maxDays: 1 })
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "withdrawal",
    })
    expect(publicId).toMatch(/^ret_/)
  })

  it("auto-approves through the state machine when autoApprove is on", async () => {
    const { ctx, one, orderPublicId, linePublicId } = setup(getDb)
    await updateReturnSettings(ctx, { autoApprove: true })
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    expect(one<string>("SELECT state FROM returns WHERE public_id = ?", publicId)).toBe("approved")
  })
})

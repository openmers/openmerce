import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../__testing__/seed"
import { approveReturn } from "./approveReturn"
import { getReturn } from "./queries/getReturn"
import { requestReturn } from "./requestReturn"
import { setReturnShipment } from "./setReturnShipment"

const DAY = 86_400_000

function setup(getDb: () => Database.Database) {
  const s = seed(getDb())
  const db = getDb()
  const deliveredAt = NOW - DAY
  const fulfillment = s.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES ('ful_1', ?, ?, 'physical', 'delivered',
       'manual', ?, ?, ?)`,
    s.order,
    s.location,
    deliveredAt,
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
  return { s, ctx, one, orderPublicId, linePublicId }
}

describeOnTargets("return shipment", (getDb) => {
  it("approve marks the return shipment as awaiting", async () => {
    const { ctx, one, orderPublicId, linePublicId } = setup(getDb)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    await approveReturn(ctx, { returnPublicId: publicId })
    expect(one<string>("SELECT shipment_status FROM returns WHERE public_id = ?", publicId)).toBe(
      "awaiting",
    )
  })

  it("records the return shipment forward and keeps its barcode", async () => {
    const { ctx, one, orderPublicId, linePublicId } = setup(getDb)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    await approveReturn(ctx, { returnPublicId: publicId })
    await setReturnShipment(ctx, {
      returnPublicId: publicId,
      returnCode: "RMA-1",
      status: "awaiting",
    })
    await setReturnShipment(ctx, {
      returnPublicId: publicId,
      carrier: "Post",
      trackingNumber: "TRK-2",
      status: "shipped",
    })
    await setReturnShipment(ctx, { returnPublicId: publicId, status: "delivered" })
    expect(await getReturn(ctx, publicId)).toMatchObject({
      returnCode: "RMA-1",
      shipmentStatus: "delivered",
      shipmentCarrier: "Post",
      trackingNumber: "TRK-2",
    })
    expect(one<number>("SELECT count(*) FROM audit_log WHERE entity_type = 'return'")).toBe(5)
  })

  it("refuses a shipment on a return that is not approved", async () => {
    const { ctx, orderPublicId, linePublicId } = setup(getDb)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    await expect(
      setReturnShipment(ctx, { returnPublicId: publicId, status: "awaiting" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("will not move the shipment status backwards", async () => {
    const { ctx, one, orderPublicId, linePublicId } = setup(getDb)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    await approveReturn(ctx, { returnPublicId: publicId })
    await setReturnShipment(ctx, { returnPublicId: publicId, status: "shipped" })
    await expect(
      setReturnShipment(ctx, { returnPublicId: publicId, status: "awaiting" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    expect(one<string>("SELECT shipment_status FROM returns WHERE public_id = ?", publicId)).toBe(
      "shipped",
    )
  })
})

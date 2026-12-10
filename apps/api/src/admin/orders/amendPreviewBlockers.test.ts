import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  guestPurchase,
  type Harness,
  NOW,
} from "../../shop/checkout/testHarness"

type OrderRow = {
  orderId: number
  lineId: number
  linePublicId: string
  variantId: number
  locationId: number
}

function rowOf(h: Harness, orderPublicId: string): OrderRow {
  return h.sqlite.write
    .prepare(
      `SELECT o.id AS orderId, l.id AS lineId, l.public_id AS linePublicId,
         l.variant_id AS variantId, l.location_id AS locationId
       FROM orders o JOIN order_lines l ON l.order_id = o.id WHERE o.public_id = ?`,
    )
    .get(orderPublicId) as OrderRow
}

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function previewOrder(quantity = 2) {
  const h = await commerceHarness(closers)
  const { order } = await guestPurchase(h, quantity)
  const a = await admin(h)
  const row = rowOf(h, order.id)
  const preview = (edits: unknown[]) => a.call("admin/orders/amendPreview", { id: order.id, edits })
  return { h, order, a, row, preview }
}

describe("admin order amendment preview refusals", () => {
  it("reports discounts and a total below the captured money", async () => {
    const discounted = await previewOrder(2)
    discounted.h.run(
      "INSERT INTO order_adjustments (order_id, source, amount, target) VALUES (?, 'manual', 100, 'order')",
      discounted.row.orderId,
    )
    const withDiscount = await discounted.preview([
      { kind: "quantity", lineId: discounted.row.linePublicId, quantity: 5 },
    ])
    expect(withDiscount.json.blockers).toContainEqual({ code: "ORDER_HAS_DISCOUNTS" })

    const lowered = await previewOrder(2)
    const below = await lowered.preview([
      { kind: "quantity", lineId: lowered.row.linePublicId, quantity: 1 },
    ])
    expect(below.json.blockers).toContainEqual({ code: "TOTAL_BELOW_HELD" })
  })

  it("reports fulfillments, several tax rows, downloads and multi-unit lines", async () => {
    const fulfilled = await previewOrder(2)
    const fulfillment = fulfilled.h.run(
      `INSERT INTO fulfillments (public_id, order_id, state, created_at, updated_at)
       VALUES ('ful_1', ?, 'cancelled', ?, ?)`,
      fulfilled.row.orderId,
      NOW,
      NOW,
    )
    fulfilled.h.run(
      "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 1)",
      fulfillment,
      fulfilled.row.lineId,
    )
    const blocked = await fulfilled.preview([
      { kind: "quantity", lineId: fulfilled.row.linePublicId, quantity: 5 },
    ])
    expect(blocked.json.blockers).toContainEqual({
      code: "LINE_FULFILLED",
      lineId: fulfilled.row.linePublicId,
    })

    const taxed = await previewOrder(2)
    taxed.h.run("DELETE FROM order_tax_lines WHERE order_id = ?", taxed.row.orderId)
    for (const rate of [1000, 1000]) {
      taxed.h.run(
        `INSERT INTO order_tax_lines (order_id, order_line_id, rate_bp, amount)
         VALUES (?, ?, ?, 0)`,
        taxed.row.orderId,
        taxed.row.lineId,
        rate,
      )
    }
    const multiTax = await taxed.preview([
      { kind: "quantity", lineId: taxed.row.linePublicId, quantity: 5 },
    ])
    expect(multiTax.json.blockers).toContainEqual({
      code: "MULTIPLE_TAX_ROWS",
      lineId: taxed.row.linePublicId,
    })

    const downloaded = await previewOrder(2)
    const media = downloaded.h.run(
      `INSERT INTO media (public_id, status, bucket, key, created_at, updated_at)
       VALUES ('med_1', 'ready', 'private', 'k1', ?, ?)`,
      NOW,
      NOW,
    )
    downloaded.h.run(
      `INSERT INTO digital_entitlements
         (public_id, order_line_id, media_id, token_hash, expires_at, download_limit,
           created_at, updated_at)
       VALUES ('ent_1', ?, ?, 'hash_1', ?, 5, ?, ?)`,
      downloaded.row.lineId,
      media,
      NOW + 1000,
      NOW,
      NOW,
    )
    const removed = await downloaded.preview([
      { kind: "remove", lineId: downloaded.row.linePublicId },
    ])
    expect(removed.json.blockers).toContainEqual({
      code: "LINE_HAS_DOWNLOADS",
      lineId: downloaded.row.linePublicId,
    })

    const bundled = await previewOrder(2)
    bundled.h.run("UPDATE product_variants SET unit_factor = 2 WHERE id = ?", bundled.row.variantId)
    const multiUnit = await bundled.preview([
      { kind: "quantity", lineId: bundled.row.linePublicId, quantity: 5 },
    ])
    expect(multiUnit.json.blockers).toContainEqual({
      code: "LINE_MULTI_UNIT",
      lineId: bundled.row.linePublicId,
    })
  })

  it("reports stock refusals", async () => {
    const short = await previewOrder(2)
    const insufficient = await short.preview([
      { kind: "add", variantId: short.h.variant, quantity: 10 },
    ])
    expect(insufficient.json.blockers).toContainEqual({
      code: "INSUFFICIENT_STOCK",
      variantId: short.h.variant,
    })

    const raised = await short.preview([
      { kind: "quantity", lineId: short.row.linePublicId, quantity: 50 },
    ])
    expect(raised.json.blockers).toContainEqual({
      code: "INSUFFICIENT_STOCK",
      variantId: short.h.variant,
    })

    const bundled = await previewOrder(2)
    bundled.h.run("UPDATE product_variants SET unit_factor = 2 WHERE id = ?", bundled.row.variantId)
    const multiUnit = await bundled.preview([
      { kind: "add", variantId: bundled.h.variant, quantity: 1 },
    ])
    expect(multiUnit.json.blockers).toContainEqual({
      code: "ADD_MULTI_UNIT",
      variantId: bundled.h.variant,
    })

    const late = await previewOrder(2)
    late.h.run(
      `INSERT INTO stock_movements
         (variant_id, location_id, kind, quantity, units, ref_type, ref_id, created_at)
       VALUES (?, ?, 'reservation', 2, 2, 'order', ?, ?)`,
      late.row.variantId,
      late.row.locationId,
      late.row.orderId,
      NOW,
    )
    const notReserved = await late.preview([
      { kind: "quantity", lineId: late.row.linePublicId, quantity: 5 },
    ])
    expect(notReserved.json.blockers).toContainEqual({ code: "STOCK_NOT_RESERVED" })
  })
})

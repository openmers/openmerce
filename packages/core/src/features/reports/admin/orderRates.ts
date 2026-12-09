import { orderLines, orders, orderTaxLines } from "@openmers/db"
import { inArray } from "drizzle-orm"
import { inChunks, type Platform } from "../../../platform"
import { allocateOrderDiscount } from "../../tax"

type RateRow = { base: number; tax: number }
export type OrderRates = Map<number, RateRow>

/** Splits `total` by weight to the cent; scaling keeps the helper from clipping to Σweights. */
export function split(total: number, weights: readonly number[]): number[] {
  return allocateOrderDiscount(
    total,
    weights.map((w) => w * 1000),
  )
}

function rateRow(rates: OrderRates, rateBp: number): RateRow {
  const row = rates.get(rateBp) ?? { base: 0, tax: 0 }
  rates.set(rateBp, row)
  return row
}

function byOrder<T extends { orderId: number }>(rows: readonly T[]): Map<number, T[]> {
  const out = new Map<number, T[]>()
  for (const row of rows) {
    const list = out.get(row.orderId)
    if (list) list.push(row)
    else out.set(row.orderId, [row])
  }
  return out
}

/**
 * Base and tax per rate for each order, so that Σ(base + tax) equals `total_gross`.
 * shortcut: order lines keep only a rounded unit net, so the exact `subtotal_net` is re-split over
 * them (cents off between rates when quantity > 1); store the line net if that ever matters.
 */
export async function loadOrderRates(
  p: Pick<Platform, "db">,
  orderIds: number[],
): Promise<Map<number, OrderRates>> {
  const [heads, lines, taxes] = await Promise.all([
    inChunks(orderIds, (ids) =>
      p.db
        .select({ id: orders.id, net: orders.subtotalNet, shipping: orders.shippingTotal })
        .from(orders)
        .where(inArray(orders.id, ids)),
    ),
    inChunks(orderIds, (ids) =>
      p.db
        .select({
          id: orderLines.id,
          orderId: orderLines.orderId,
          unitNet: orderLines.unitPriceNet,
          quantity: orderLines.quantity,
        })
        .from(orderLines)
        .where(inArray(orderLines.orderId, ids)),
    ),
    inChunks(orderIds, (ids) =>
      p.db.select().from(orderTaxLines).where(inArray(orderTaxLines.orderId, ids)),
    ),
  ])
  const linesByOrder = byOrder(lines)
  const taxesByOrder = byOrder(taxes)

  const out = new Map<number, OrderRates>()
  for (const head of heads) {
    const rates: OrderRates = new Map()
    const own = linesByOrder.get(head.id) ?? []
    const tax = taxesByOrder.get(head.id) ?? []
    const nets = split(
      head.net,
      own.map((l) => l.unitNet * l.quantity),
    )
    own.forEach((line, i) => {
      const taxLine = tax.find((t) => t.orderLineId === line.id)
      const row = rateRow(rates, taxLine?.rateBp ?? 0)
      row.base += nets[i] ?? 0
      row.tax += taxLine?.amount ?? 0
    })
    const shippingTax = tax.find((t) => t.orderLineId === null)
    if (head.shipping > 0) {
      const row = rateRow(rates, shippingTax?.rateBp ?? 0)
      row.base += head.shipping - (shippingTax?.amount ?? 0)
      row.tax += shippingTax?.amount ?? 0
    }
    out.set(head.id, rates)
  }
  return out
}

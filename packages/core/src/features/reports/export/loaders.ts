import {
  channelStockLocations,
  customers,
  orderLines,
  orders,
  productVariants,
  stockLevels,
  stockLocations,
} from "@openmers/db"
import { and, asc, eq, gt, gte, lt, ne, sql } from "drizzle-orm"
import { toMajorUnits } from "../../../lib/money"
import type { Platform } from "../../../platform"
import { productLoader } from "./productLoader"
import type { ExportRow, RowLoader } from "./rows"
import type { ExportKind } from "./types"

const iso = (ms: number) => new Date(ms).toISOString()

function orderLoader(
  p: Pick<Platform, "db">,
  channelId: number,
  range: { start: number; end: number } | null,
): RowLoader {
  return async (after, limit) => {
    const rows = await p.db
      .select({
        id: orders.id,
        publicId: orders.publicId,
        number: orders.number,
        state: orders.state,
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
        currency: orders.currency,
        subtotalNet: orders.subtotalNet,
        taxTotal: orders.taxTotal,
        discountTotal: orders.discountTotal,
        shippingTotal: orders.shippingTotal,
        totalGross: orders.totalGross,
        placedAt: orders.placedAt,
        customer: customers.publicId,
      })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .where(
        and(
          eq(orders.channelId, channelId),
          gt(orders.id, after),
          ...(range ? [gte(orders.placedAt, range.start), lt(orders.placedAt, range.end)] : []),
        ),
      )
      .orderBy(asc(orders.id))
      .limit(limit)
    return rows.map((r) => ({
      id: r.id,
      cells: [
        r.publicId,
        r.number,
        r.state,
        r.paymentStatus,
        r.fulfillmentStatus,
        r.currency,
        toMajorUnits(r.subtotalNet, r.currency),
        toMajorUnits(r.taxTotal, r.currency),
        toMajorUnits(r.discountTotal, r.currency),
        toMajorUnits(r.shippingTotal, r.currency),
        toMajorUnits(r.totalGross, r.currency),
        r.customer,
        iso(r.placedAt),
      ],
    }))
  }
}

function orderLineLoader(
  p: Pick<Platform, "db">,
  channelId: number,
  range: { start: number; end: number } | null,
): RowLoader {
  return async (after, limit) => {
    const rows = await p.db
      .select({
        id: orderLines.id,
        publicId: orderLines.publicId,
        order: orders.publicId,
        number: orders.number,
        sku: orderLines.sku,
        name: orderLines.name,
        quantity: orderLines.quantity,
        unitPriceNet: orderLines.unitPriceNet,
        unitPriceGross: orderLines.unitPriceGross,
        currency: orders.currency,
        stockUnits: orderLines.stockUnits,
        fulfillmentType: orderLines.fulfillmentType,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .where(
        and(
          eq(orders.channelId, channelId),
          gt(orderLines.id, after),
          ...(range ? [gte(orders.placedAt, range.start), lt(orders.placedAt, range.end)] : []),
        ),
      )
      .orderBy(asc(orderLines.id))
      .limit(limit)
    return rows.map((r) => ({
      id: r.id,
      cells: [
        r.publicId,
        r.order,
        r.number,
        r.sku,
        r.name,
        r.quantity,
        toMajorUnits(r.unitPriceNet, r.currency),
        toMajorUnits(r.unitPriceGross, r.currency),
        r.currency,
        r.stockUnits,
        r.fulfillmentType,
      ],
    }))
  }
}

/** Customers are channel-bound through `customer_channels`; anonymized rows never leave. */
function customerLoader(p: Pick<Platform, "db">, channelId: number): RowLoader {
  return async (after, limit) => {
    const rows = await p.db
      .select({
        id: customers.id,
        publicId: customers.publicId,
        email: customers.email,
        firstName: customers.firstName,
        lastName: customers.lastName,
        companyName: customers.companyName,
        phone: customers.phone,
        state: customers.state,
        createdAt: customers.createdAt,
      })
      .from(customers)
      .where(
        and(
          ne(customers.state, "anonymized"),
          gt(customers.id, after),
          sql`EXISTS (SELECT 1 FROM customer_channels cc
            WHERE cc.customer_id = ${customers.id} AND cc.channel_id = ${channelId})`,
        ),
      )
      .orderBy(asc(customers.id))
      .limit(limit)
    return rows.map((r) => ({
      id: r.id,
      cells: [
        r.publicId,
        r.email,
        r.firstName,
        r.lastName,
        r.companyName,
        r.phone,
        r.state,
        iso(r.createdAt),
      ],
    }))
  }
}

/** Stock is channel-bound through the stock locations linked to the request channel. */
function stockLoader(p: Pick<Platform, "db">, channelId: number): RowLoader {
  return async (after, limit) => {
    const rows = await p.db
      .select({
        cursor: sql<number>`stock_levels.rowid`,
        variant: productVariants.publicId,
        sku: productVariants.sku,
        location: stockLocations.publicId,
        onHand: stockLevels.onHand,
        reserved: stockLevels.reserved,
        safety: stockLevels.safety,
      })
      .from(stockLevels)
      .innerJoin(
        channelStockLocations,
        and(
          eq(channelStockLocations.locationId, stockLevels.locationId),
          eq(channelStockLocations.channelId, channelId),
        ),
      )
      .innerJoin(productVariants, eq(productVariants.id, stockLevels.variantId))
      .innerJoin(stockLocations, eq(stockLocations.id, stockLevels.locationId))
      .where(sql`stock_levels.rowid > ${after}`)
      .orderBy(sql`stock_levels.rowid`)
      .limit(limit)
    return rows.map((r) => ({
      id: Number(r.cursor),
      cells: [
        r.variant,
        r.sku,
        r.location,
        r.onHand,
        r.reserved,
        r.safety,
        r.onHand - r.reserved - r.safety,
      ],
    }))
  }
}

export function loaderFor(
  p: Pick<Platform, "db">,
  kind: ExportKind,
  channelId: number,
  range: { start: number; end: number } | null,
): RowLoader {
  if (kind === "orders") return orderLoader(p, channelId, range)
  if (kind === "order_lines") return orderLineLoader(p, channelId, range)
  if (kind === "customers") return customerLoader(p, channelId)
  if (kind === "products") return productLoader(p)
  return stockLoader(p, channelId)
}

export type { ExportRow }

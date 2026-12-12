import {
  consents,
  customerPaymentMethods,
  customers,
  orderLines,
  orders,
  products,
  productVariants,
  returns,
  wishlistItems,
} from "@openmers/db"
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { exportCustomerBackInStock } from "../../backInStock"
import { exportCustomerReviews } from "../../reviews"
import { listAccountAddresses } from "../account/getAccount"

/** Row caps per section; a capped section is named in `truncated`. */
export const CUSTOMER_EXPORT_LIMITS = {
  orders: 500,
  orderLines: 5000,
  returns: 500,
  consents: 1000,
  favourites: 500,
  reviews: 500,
  backInStock: 500,
} as const

export type ExportCustomerDataInput = { customerId: number; channelId: number; now: number }

/**
 * Personal data copy (`11-musteriler`, right of access) of one customer, built from an allow-list of
 * columns: credentials, session or token values, payment provider tokens, admin notes, tags and
 * internal metadata never enter it. Orders (and their returns) are limited to the given channel.
 */
export async function exportCustomerData(
  platform: Pick<Platform, "db">,
  input: ExportCustomerDataInput,
) {
  const db = platform.db
  const { customerId, channelId } = input
  const [profile] = await db
    .select({
      id: customers.publicId,
      email: customers.email,
      emailVerifiedAt: customers.emailVerifiedAt,
      firstName: customers.firstName,
      lastName: customers.lastName,
      companyName: customers.companyName,
      phone: customers.phone,
      locale: customers.locale,
      source: customers.source,
      state: customers.state,
      customFields: customers.customFields,
      deletionRequestedAt: customers.deletionRequestedAt,
      createdAt: customers.createdAt,
      updatedAt: customers.updatedAt,
    })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1)
  if (!profile) return null

  // Subquery instead of an id list: D1 caps bound parameters per statement.
  const orderIds = sql`(SELECT ${orders.id} FROM ${orders}
    WHERE ${orders.customerId} = ${customerId} AND ${orders.channelId} = ${channelId}
    ORDER BY ${orders.placedAt} DESC, ${orders.id} DESC LIMIT ${CUSTOMER_EXPORT_LIMITS.orders})`
  const [
    addressBook,
    paymentMethods,
    orderRows,
    lineRows,
    returnRows,
    consentRows,
    favouriteRows,
    reviewRows,
    backInStockRows,
  ] = await Promise.all([
    listAccountAddresses(platform, customerId),
    db
      .select({
        id: customerPaymentMethods.publicId,
        handler: customerPaymentMethods.handler,
        brand: customerPaymentMethods.brand,
        last4: customerPaymentMethods.last4,
        expMonth: customerPaymentMethods.expMonth,
        expYear: customerPaymentMethods.expYear,
        isDefault: customerPaymentMethods.isDefault,
        createdAt: customerPaymentMethods.createdAt,
      })
      .from(customerPaymentMethods)
      .where(
        and(
          eq(customerPaymentMethods.customerId, customerId),
          isNull(customerPaymentMethods.deletedAt),
        ),
      )
      .orderBy(asc(customerPaymentMethods.id)),
    db
      .select({
        key: orders.id,
        id: orders.publicId,
        number: orders.number,
        placedAt: orders.placedAt,
        state: orders.state,
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
        currency: orders.currency,
        subtotalNet: orders.subtotalNet,
        taxTotal: orders.taxTotal,
        discountTotal: orders.discountTotal,
        shippingTotal: orders.shippingTotal,
        totalGross: orders.totalGross,
        shippingAddress: orders.shippingAddress,
        billingAddress: orders.billingAddress,
        lang: orders.lang,
      })
      .from(orders)
      .where(and(eq(orders.customerId, customerId), eq(orders.channelId, channelId)))
      .orderBy(desc(orders.placedAt), desc(orders.id))
      .limit(CUSTOMER_EXPORT_LIMITS.orders + 1),
    db
      .select({
        key: orderLines.id,
        orderKey: orderLines.orderId,
        id: orderLines.publicId,
        name: orderLines.name,
        sku: orderLines.sku,
        quantity: orderLines.quantity,
        unitPriceGross: orderLines.unitPriceGross,
        personalization: orderLines.personalization,
      })
      .from(orderLines)
      .where(sql`${orderLines.orderId} IN ${orderIds}`)
      .orderBy(asc(orderLines.orderId), asc(orderLines.id))
      .limit(CUSTOMER_EXPORT_LIMITS.orderLines + 1),
    db
      .select({
        id: returns.publicId,
        orderNumber: orders.number,
        state: returns.state,
        kind: returns.kind,
        reason: returns.reason,
        lines: returns.lines,
        createdAt: returns.createdAt,
      })
      .from(returns)
      .innerJoin(orders, eq(orders.id, returns.orderId))
      .where(and(eq(orders.customerId, customerId), eq(orders.channelId, channelId)))
      .orderBy(desc(returns.createdAt), desc(returns.id))
      .limit(CUSTOMER_EXPORT_LIMITS.returns + 1),
    db
      .select({
        channel: consents.channel,
        purpose: consents.purpose,
        status: consents.status,
        source: consents.source,
        textVersion: consents.textVersion,
        createdAt: consents.createdAt,
      })
      .from(consents)
      .where(eq(consents.customerId, customerId))
      .orderBy(desc(consents.createdAt), desc(consents.id))
      .limit(CUSTOMER_EXPORT_LIMITS.consents + 1),
    db
      .select({
        productId: products.publicId,
        variantId: productVariants.publicId,
        createdAt: wishlistItems.createdAt,
      })
      .from(wishlistItems)
      .innerJoin(products, eq(products.id, wishlistItems.productId))
      .leftJoin(productVariants, eq(productVariants.id, wishlistItems.variantId))
      .where(and(eq(wishlistItems.customerId, customerId), eq(wishlistItems.channelId, channelId)))
      .orderBy(desc(wishlistItems.createdAt), desc(wishlistItems.id))
      .limit(CUSTOMER_EXPORT_LIMITS.favourites + 1),
    exportCustomerReviews(db, customerId, CUSTOMER_EXPORT_LIMITS.reviews + 1),
    exportCustomerBackInStock(db, customerId, channelId, CUSTOMER_EXPORT_LIMITS.backInStock + 1),
  ])

  const truncated: string[] = []
  const cap = <T>(name: keyof typeof CUSTOMER_EXPORT_LIMITS, rows: T[]): T[] => {
    if (rows.length <= CUSTOMER_EXPORT_LIMITS[name]) return rows
    truncated.push(name)
    return rows.slice(0, CUSTOMER_EXPORT_LIMITS[name])
  }
  const lines = cap("orderLines", lineRows)
  const linePublicIds = new Map(lines.map((line) => [line.key, line.id]))
  const linesByOrder = new Map<number, Omit<(typeof lines)[number], "key" | "orderKey">[]>()
  for (const { key: _k, orderKey, ...line } of lines) {
    linesByOrder.set(orderKey, [...(linesByOrder.get(orderKey) ?? []), line])
  }

  return {
    exportedAt: input.now,
    truncated,
    profile,
    addresses: addressBook?.items ?? [],
    paymentMethods,
    orders: cap("orders", orderRows).map(({ key, ...order }) => ({
      ...order,
      lines: linesByOrder.get(key) ?? [],
    })),
    returns: cap("returns", returnRows).map((row) => ({
      ...row,
      lines: row.lines.map((line) => ({
        lineId: linePublicIds.get(line.order_line_id) ?? null,
        quantity: line.quantity,
      })),
    })),
    consents: cap("consents", consentRows),
    favourites: cap("favourites", favouriteRows),
    reviews: cap("reviews", reviewRows),
    backInStock: cap("backInStock", backInStockRows),
  }
}

export type CustomerDataExport = NonNullable<Awaited<ReturnType<typeof exportCustomerData>>>

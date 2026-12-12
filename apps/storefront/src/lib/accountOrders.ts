import { accountOrderDocumentPath, accountOrderPath, accountOrdersPath } from "./accountRoutes"
import type { ShopClient } from "./api"
import { type PersonalizationLine, personalizationLines } from "./personalizationValues"
import { formatPrice } from "./present"

// Presentation model and pure parsing for the JS-free order pages. No I/O and no Astro, so the
// cursor rules, the detail model and the return form are unit-tested without a request.

export const MAX_CURSOR_LENGTH = 512

type OrderListData = Awaited<ReturnType<ShopClient["orders"]["list"]>>
type OrderData = Awaited<ReturnType<ShopClient["orders"]["get"]>>["order"]
type ReturnSettingsData = Awaited<ReturnType<ShopClient["returns"]["settings"]>>
type ReturnItemData = Awaited<ReturnType<ShopClient["returns"]["list"]>>["items"][number]

/** A cursor is accepted only while it is short enough for the contract's `1..512` input. */
export function validCursor(raw: string | null): string | undefined {
  const cursor = raw?.trim() ?? ""
  return cursor.length > 0 && cursor.length <= MAX_CURSOR_LENGTH ? cursor : undefined
}

/** Dates render in the page language, always in UTC (server-side rendering has no visitor zone). */
export function formatOrderDate(ms: number, lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" }).format(ms)
  } catch {
    return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(ms)
  }
}

export type OrderListRowModel = {
  id: string
  href: string
  number: string
  dateText: string
  state: string
  totalText: string
}

export type OrderListModel = { rows: OrderListRowModel[]; nextPath: string | null }

export function toOrderListModel(
  page: OrderListData,
  lang: string,
  defaultLang: string,
): OrderListModel {
  const base = accountOrdersPath(lang, defaultLang)
  const cursor = validCursor(page.nextCursor)
  return {
    rows: page.items.map((item) => ({
      id: item.id,
      href: accountOrderPath(lang, defaultLang, item.id),
      number: item.number,
      dateText: formatOrderDate(item.placedAt, lang),
      state: item.state,
      totalText: formatPrice(item.totalGross, item.currency),
    })),
    nextPath: cursor ? `${base}?cursor=${encodeURIComponent(cursor)}` : null,
  }
}

export type OrderLineModel = {
  id: string
  name: string
  sku: string | null
  quantity: number
  personalization: PersonalizationLine[]
  /** Units the return form may offer; zero means the line cannot be returned. */
  returnableQuantity: number
  unitText: string
  totalText: string
}
export type OrderTotalsModel = {
  subtotalText: string
  discountText: string
  shippingText: string
  taxText: string
  totalText: string
}
export type OrderPaymentModel = {
  id: string
  state: string
  amountText: string
  refundedText: string
}
export type OrderFulfillmentModel = {
  state: string
  carrier: string | null
  trackingNumber: string | null
  deliveredText: string | null
}
export type ReturnSummaryModel = {
  id: string
  state: string
  kind: string
  dateText: string
  rejectionReason: string | null
}
export type ReturnSettingsModel = {
  canRequest: boolean
  description: string
  maxDays: number
}
export type OrderDetailModel = {
  id: string
  number: string
  dateText: string
  state: string
  paymentStatus: string
  fulfillmentStatus: string
  documentPath: string
  lines: OrderLineModel[]
  totals: OrderTotalsModel
  payments: OrderPaymentModel[]
  fulfillments: OrderFulfillmentModel[]
  /** Unpaid and unshipped; the API makes the final call when the form is sent. */
  cancellable: boolean
}

export function toOrderDetailModel(
  order: OrderData,
  lang: string,
  defaultLang: string,
): OrderDetailModel {
  const money = (minor: number) => formatPrice(minor, order.currency)
  return {
    id: order.id,
    number: order.number,
    dateText: formatOrderDate(order.placedAt, lang),
    state: order.state,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    documentPath: accountOrderDocumentPath(lang, defaultLang, order.id),
    cancellable:
      order.state === "placed" &&
      order.paymentStatus === "awaiting" &&
      order.fulfillmentStatus === "unfulfilled" &&
      !order.payments.some((p) => p.state === "authorized" || p.state === "settled"),
    lines: order.lines.map((line) => ({
      id: line.id,
      name: line.name,
      sku: line.sku,
      quantity: line.quantity,
      personalization: personalizationLines(line.personalization, line.images),
      returnableQuantity: line.returnableQuantity,
      unitText: money(line.unitPriceGross),
      totalText: money(line.unitPriceGross * line.quantity),
    })),
    totals: {
      subtotalText: money(order.subtotalNet),
      discountText: money(order.discountTotal),
      shippingText: money(order.shippingTotal),
      taxText: money(order.taxTotal),
      totalText: money(order.totalGross),
    },
    payments: order.payments.map((payment) => ({
      id: payment.id,
      state: payment.state,
      amountText: formatPrice(payment.amount, payment.currency),
      refundedText: formatPrice(payment.refunded, payment.currency),
    })),
    fulfillments: order.fulfillments.map((fulfillment) => ({
      state: fulfillment.state,
      carrier: fulfillment.carrier,
      trackingNumber: fulfillment.trackingNumber,
      deliveredText:
        fulfillment.deliveredAt === null ? null : formatOrderDate(fulfillment.deliveredAt, lang),
    })),
  }
}

export function toReturnSettingsModel(settings: ReturnSettingsData): ReturnSettingsModel {
  return {
    canRequest: settings.customerCanRequest,
    description: settings.description,
    maxDays: settings.maxDays,
  }
}

export function toReturnListModel(items: ReturnItemData[], lang: string): ReturnSummaryModel[] {
  return items.map((item) => ({
    id: item.id,
    state: item.state,
    kind: item.kind,
    dateText: formatOrderDate(item.createdAt, lang),
    rejectionReason: item.state === "rejected" ? item.rejectionReason : null,
  }))
}

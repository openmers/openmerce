import { accountOrderDocumentPath, accountOrderPath, accountOrdersPath } from "./accountRoutes"
import type { ShopClient } from "./api"
import { formatPrice } from "./present"

// Presentation model and pure parsing for the JS-free order pages. No I/O and no Astro, so the
// cursor rules, the detail model and the return form are unit-tested without a request.

export const MAX_CURSOR_LENGTH = 512
const MAX_REASON_LENGTH = 500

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
    lines: order.lines.map((line) => ({
      id: line.id,
      name: line.name,
      sku: line.sku,
      quantity: line.quantity,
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
  }))
}

export type ReturnFormLine = { id: string; quantity: number }
export type ReturnKind = "withdrawal" | "other"
export type ReturnFormError =
  | "no_items"
  | "invalid_quantity"
  | "quantity_too_large"
  | "invalid_kind"
  | "reason_too_long"
export type ReturnFormResult =
  | {
      ok: true
      lines: { orderLineId: string; quantity: number }[]
      kind: ReturnKind
      reason?: string
    }
  | { ok: false; error: ReturnFormError }

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

/**
 * Reads the per-line `quantity-<orderLineId>` inputs. Only lines passed in are considered, so
 * a crafted field for an unknown line is ignored. Quantity 0 means "not returned"; at least one
 * line must be greater than zero.
 */
export function parseReturnForm(formData: FormData, lines: ReturnFormLine[]): ReturnFormResult {
  const kindRaw = field(formData, "kind")
  if (kindRaw !== "withdrawal" && kindRaw !== "other") return { ok: false, error: "invalid_kind" }
  const reason = field(formData, "reason")
  if (reason.length > MAX_REASON_LENGTH) return { ok: false, error: "reason_too_long" }

  const selected: { orderLineId: string; quantity: number }[] = []
  for (const line of lines) {
    const raw = field(formData, `quantity-${line.id}`)
    if (raw === "") continue
    if (!/^\d+$/.test(raw)) return { ok: false, error: "invalid_quantity" }
    const quantity = Number(raw)
    if (quantity > line.quantity) return { ok: false, error: "quantity_too_large" }
    if (quantity > 0) selected.push({ orderLineId: line.id, quantity })
  }
  if (selected.length === 0) return { ok: false, error: "no_items" }
  return { ok: true, lines: selected, kind: kindRaw, ...(reason ? { reason } : {}) }
}

const RETURN_ERROR_MESSAGES: Record<string, string> = {
  no_items: "Select at least one item to return.",
  invalid_quantity: "Enter a whole number for each item.",
  quantity_too_large: "You can return at most the ordered quantity.",
  invalid_kind: "Choose a return type.",
  reason_too_long: "Keep the reason under 500 characters.",
  window_closed: "The return window for this order has closed.",
  returns_disabled: "Returns are not available for this order.",
  invalid_return: "This return does not match the order.",
  request_failed: "Something went wrong. Please try again in a moment.",
}

export function returnErrorMessage(code: string | null): string | null {
  if (!code) return null
  return RETURN_ERROR_MESSAGES[code] ?? "Something went wrong. Please try again in a moment."
}

export function returnStatusMessage(code: string | null): string | null {
  return code === "return_requested" ? "Your return request has been received." : null
}

/** API return errors keep their domain codes; anything unexpected becomes one generic message. */
export function returnErrorCode(code: string | undefined): string {
  if (code === "WINDOW_CLOSED") return "window_closed"
  if (code === "CUSTOMER_RETURNS_DISABLED") return "returns_disabled"
  if (code === "INVALID_INPUT" || code === "CONFLICT" || code === "NOT_FOUND")
    return "invalid_return"
  return "request_failed"
}

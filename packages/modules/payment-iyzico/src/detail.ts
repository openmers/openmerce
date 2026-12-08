import { type Normalized, PaymentError } from "@openmers/core"
import type { IyzicoResponse } from "./http"
import { decimalToMinor } from "./money"

export type ItemTransaction = {
  paymentTransactionId?: string
  price?: string | number
  paidPrice?: string | number
  refundedPrice?: string | number
}

export type InitializeResponse = IyzicoResponse & {
  token?: string
  paymentPageUrl?: string
  checkoutFormContent?: string
}

export type OperationResponse = IyzicoResponse & { refundHostReference?: string }

export type PaymentDetail = IyzicoResponse & {
  paymentId?: string
  paymentStatus?: string
  price?: string | number
  paidPrice?: string | number
  refundedPrice?: string | number
  currency?: string
  conversationId?: string
  /** Checkout form returns the merchant order id here; detail may omit conversationId. */
  basketId?: string
  itemTransactions?: ItemTransaction[]
}

export function providerFailure(response: IyzicoResponse): PaymentError {
  const code = response.errorCode ? `${response.errorCode}: ` : ""
  return new PaymentError(
    "UNKNOWN_EVENT",
    `iyzico: ${code}${response.errorMessage ?? "request failed"}`,
  )
}

function refundedMinor(detail: PaymentDetail, currency: string): number {
  if (detail.refundedPrice !== undefined) return decimalToMinor(detail.refundedPrice, currency)
  let total = 0
  for (const item of detail.itemTransactions ?? []) {
    if (item.refundedPrice !== undefined) total += decimalToMinor(item.refundedPrice, currency)
  }
  return total
}

/** Maps a `/payment/detail` or checkout-form result to the port's normalized state. */
export function normalizeDetail(detail: PaymentDetail, fallbackReference: string): Normalized {
  const reference = detail.paymentId ?? fallbackReference
  const currency = detail.currency ?? "TRY"
  const paymentStatus = detail.paymentStatus ?? ""
  const eventId = `iyzico:${reference}:${paymentStatus || "UNKNOWN"}`
  const reservationPublicId = detail.conversationId ?? detail.basketId ?? ""

  const refunded = refundedMinor(detail, currency)
  if (refunded > 0) {
    return { kind: "refundSync", eventId, reference, refundedAmount: refunded, currency }
  }
  if (paymentStatus === "SUCCESS") {
    const paid = detail.paidPrice ?? detail.price
    return {
      kind: "paid",
      eventId,
      reservationPublicId,
      reference,
      amount: paid === undefined ? 0 : decimalToMinor(paid, currency),
      currency,
      captured: true,
    }
  }
  if (paymentStatus === "FAILURE")
    return { kind: "release", eventId, reservationPublicId, reference }
  return { kind: "pending", eventId, reservationPublicId, reference }
}

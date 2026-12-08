import type { Normalized, WebhookRequest } from "@openmers/core"
import type { IyzicoArgs } from "./args"
import { decimalToMinor } from "./money"
import { verifyHmacHex } from "./signature"

type Payload = Record<string, unknown>

const SIGNATURE_HEADERS = ["x-iyz-signature-v3", "X-IYZ-SIGNATURE-V3"]

function text(value: unknown): string | null {
  return typeof value === "string" && value !== ""
    ? value
    : typeof value === "number"
      ? String(value)
      : null
}

/**
 * iyzico signs webhooks with `X-IYZ-SIGNATURE-V3`: hex HMAC-SHA256 over an ordered concatenation,
 * using the secret key both as HMAC key and as the first field. Direct (Non-3DS/3DS) and HPP
 * (checkout form) payloads differ, so the presence of `token` picks the formula.
 * https://docs.iyzico.com/en/advanced/webhook
 */
export async function verifyIyzicoWebhook(
  args: Pick<IyzicoArgs, "secretKey">,
  request: WebhookRequest,
): Promise<Normalized | null> {
  const signature = SIGNATURE_HEADERS.map((name) => request.headers.get(name)).find(
    (value): value is string => typeof value === "string" && value !== "",
  )
  if (!signature) return null

  let body: Payload
  try {
    const parsed: unknown = JSON.parse(request.body)
    if (typeof parsed !== "object" || parsed === null) return null
    body = parsed as Payload
  } catch {
    return null
  }

  const eventType = text(body.iyziEventType)
  const status = text(body.status)
  const token = text(body.token)
  // HPP payloads sign `iyziPaymentId`; direct payloads sign `paymentId`. Samples show the same id.
  const paymentId = token
    ? (text(body.iyziPaymentId) ?? text(body.paymentId))
    : (text(body.paymentId) ?? text(body.iyziPaymentId))
  const conversationId = text(body.paymentConversationId)
  if (!eventType || !status || !paymentId || !conversationId) return null

  const fields = `${eventType}${paymentId}${conversationId}${status}`
  const signed = token
    ? `${args.secretKey}${eventType}${paymentId}${token}${conversationId}${status}`
    : `${args.secretKey}${fields}`
  if (!(await verifyHmacHex(args.secretKey, signed, signature))) return null

  const eventId = text(body.iyziReferenceCode) ?? `${eventType}:${paymentId}:${status}`
  const currency = text(body.currency) ?? "TRY"
  const base = { eventId, reservationPublicId: conversationId }

  if (eventType.includes("REFUND")) {
    const amount = text(body.refundedPrice) ?? text(body.price) ?? "0"
    return {
      kind: "refundSync",
      reference: paymentId,
      refundedAmount: decimalToMinor(amount, currency),
      currency,
      providerRefundId: text(body.refundId) ?? undefined,
      eventId,
    }
  }
  if (status === "SUCCESS") {
    const amount = text(body.paidPrice) ?? text(body.price) ?? "0"
    return {
      kind: "paid",
      ...base,
      reference: paymentId,
      amount: decimalToMinor(amount, currency),
      currency,
      captured: true,
    }
  }
  if (status === "FAILURE") return { kind: "release", ...base, reference: paymentId }
  // INIT_THREEDS, CALLBACK_THREEDS, BKM_POS_SELECTED, ...: payment is still in flight.
  return { kind: "pending", ...base, reference: paymentId }
}

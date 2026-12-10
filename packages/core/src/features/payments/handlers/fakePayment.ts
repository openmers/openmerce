import { z } from "zod"
import type { PaymentHandler } from "../port/paymentHandler"
import { parseArgs } from "./bankTransfer"

/** Public origin the redirect is built from; the method row supplies it in development. */
export const fakePaymentArgs = z.object({
  baseUrl: z.string().url(),
})

/**
 * Unsigned webhook body the local page posts back. Only the two development outcomes are
 * normalized; anything else is rejected as not authentic.
 */
const fakeWebhookBody = z.object({
  eventId: z.string().min(1).optional(),
  kind: z.enum(["paid", "release"]),
  reservationPublicId: z.string().min(1),
  reference: z.string().min(1),
  amount: z.number().int().positive().optional(),
  currency: z.string().min(1).optional(),
  captured: z.boolean().optional(),
})

/**
 * Development-only hosted payment handler (roadmap 7 item 56 §10). It sends the shopper to a
 * local page and accepts an unsigned JSON webhook, so it must never be registered in production.
 */
export const fakePayment: PaymentHandler = {
  code: "fake",
  kind: "hosted",
  async createCheckout(_ctx, target, args) {
    const { baseUrl } = parseArgs(fakePaymentArgs, args)
    const url = new URL("/dev/fake-pay", baseUrl)
    url.searchParams.set("reservation", target.publicId)
    url.searchParams.set("amount", String(target.amount))
    url.searchParams.set("currency", target.currency)
    return { redirectUrl: url.toString() }
  },
  async verifyWebhook(_ctx, request, _args) {
    let json: unknown
    try {
      json = JSON.parse(request.body)
    } catch {
      return null
    }
    const parsed = fakeWebhookBody.safeParse(json)
    if (!parsed.success) return null
    const body = parsed.data
    const eventId = body.eventId ?? `${body.kind}:${body.reference}:${body.reservationPublicId}`
    if (body.kind === "release") {
      return {
        kind: "release",
        eventId,
        reservationPublicId: body.reservationPublicId,
        reference: body.reference,
      }
    }
    if (body.amount === undefined || body.currency === undefined) return null
    return {
      kind: "paid",
      eventId,
      reservationPublicId: body.reservationPublicId,
      reference: body.reference,
      amount: body.amount,
      currency: body.currency,
      captured: body.captured ?? true,
    }
  },
}

import {
  applyNormalized,
  CheckoutError,
  getReservation,
  handleWebhook,
  PaymentError,
  type PaymentMethod,
  type Platform,
} from "@openmers/core"
import type { Context } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import type { CommerceConfigSource } from "../../commerce/config"
import type { AppEnv } from "../../http/env"
import { apiError } from "../../http/errors"

export type WebhookRouteOptions = {
  platform: Platform
  commerce: CommerceConfigSource
  now?: () => number
  log?: (message: string, error: unknown) => void
}

type Answer = [ContentfulStatusCode, "INVALID_INPUT" | "CONFLICT" | "NOT_FOUND" | "INTERNAL"]
type Log = (message: string, error: unknown) => void

const RETURN_PATH = "/checkout/return"

/**
 * Expected outcomes → status. Retryable (event before its payment, unknown kind) and an unknown
 * reservation answer 5xx so the provider delivers again (06 §3); a bad signature or a conflicting
 * event is final (4xx). The body is always the generic code + `requestId`.
 * Kept separate from the oRPC mapper: this Hono route is outside oRPC and needs a provider retry.
 */
function answer(error: unknown): Answer | null {
  if (error instanceof PaymentError) {
    if (error.retryable) return [503, "INTERNAL"]
    if (error.code === "INVALID_SIGNATURE" || error.code === "INVALID_INPUT") {
      return [400, "INVALID_INPUT"]
    }
    if (error.code === "NOT_FOUND") return [404, "NOT_FOUND"]
    return [409, "CONFLICT"]
  }
  if (error instanceof CheckoutError) {
    return error.code === "NOT_FOUND" ? [503, "INTERNAL"] : [409, "CONFLICT"]
  }
  return null
}

/** Relative on purpose: the callback may arrive on another host than the checkout page. */
function toReturn(c: Context<AppEnv>, reservation?: string): Response {
  const location = reservation
    ? `${RETURN_PATH}?reservation=${encodeURIComponent(reservation)}`
    : RETURN_PATH
  return c.redirect(location, 303)
}

/**
 * The shopper's browser came back from a hosted page (`browserReturn`): the body is untrusted, so
 * only its provider reference is used. Re-read the truth with `fetchStatus` and settle on the same
 * path as the webhook and the return page, so racing them yields one order. A reservation created
 * for a different payment method is never settled here. Order data is not returned; the browser
 * is redirected to the return page.
 */
async function browserReturn(
  c: Context<AppEnv>,
  opts: WebhookRouteOptions,
  method: PaymentMethod,
  reference: string,
  now: number,
  log: Log,
): Promise<Response> {
  if (!method.handler.fetchStatus) return toReturn(c)
  try {
    const truth = await method.handler.fetchStatus({ now }, reference, method.args)
    if (truth.kind === "refundSync" || truth.reservationPublicId === "") return toReturn(c)
    const rsv = await getReservation(opts.platform, truth.reservationPublicId)
    // A reservation created for another method is not ours to settle on this provider.
    if (!rsv || rsv.paymentMethodId !== method.id) {
      log(`payment browser return ${method.code} ignored`, new Error("unknown reservation"))
      return toReturn(c)
    }
    await applyNormalized({ platform: opts.platform, now }, method, {
      ...truth,
      eventId: `return:${truth.reservationPublicId}`,
    })
    return toReturn(c, truth.reservationPublicId)
  } catch (error) {
    log(`payment browser return ${method.code} failed`, error)
    return toReturn(c)
  }
}

/**
 * `POST /hooks/payments/:method`, the single webhook route (22.9): it never knows the provider;
 * the method's handler verifies and normalizes. CSRF and rate limiting skip `/hooks/` (the
 * signature is the check). An unknown or disabled method is 404; internal errors never leak.
 * A hosted page's browser return is detected by the handler (`browserReturn`) before the signed
 * webhook flow, so the two never mix.
 */
export function paymentWebhook(opts: WebhookRouteOptions) {
  const log = opts.log ?? ((m, e) => console.error(m, e))
  return async (c: Context<AppEnv>): Promise<Response> => {
    const now = opts.now?.() ?? Date.now()
    const config = await opts.commerce.get(now)
    const method = config.payments.byCode(c.req.param("method") ?? "")
    if (!method) return apiError(c, 404, "NOT_FOUND")
    const body = await c.req.text()
    const headers = c.req.raw.headers
    const reference = method.handler.browserReturn?.({ body, headers }) ?? null
    if (reference !== null) return browserReturn(c, opts, method, reference, now, log)
    try {
      await handleWebhook({ platform: opts.platform, now }, { method, request: { body, headers } })
      return c.json({ ok: true })
    } catch (error) {
      const known = answer(error)
      log(`payment webhook ${method.code} failed`, error)
      return known ? apiError(c, known[0], known[1]) : apiError(c, 500, "INTERNAL")
    }
  }
}

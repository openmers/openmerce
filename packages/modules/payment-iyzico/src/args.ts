import { PaymentError } from "@openmers/core"
import { z } from "zod"
import type { FetchLike } from "./http"
import { type IyzicoConfig, normalizeBaseUrl } from "./http"

const jsonObject = z.record(z.string(), z.unknown())

/**
 * Runtime arguments of the iyzico handler. The secret-free part (`mode`, `callbackUrl`, buyer
 * defaults, ...) can live in `handler_args`; `apiKey`/`secretKey` are merged in from the secrets
 * vault by the host right before the handler is called, and must never be persisted or logged.
 */
export const iyzicoArgs = z.object({
  /** No default: a method must say explicitly whether it talks to the sandbox or to live iyzico. */
  mode: z.enum(["sandbox", "live"]),
  apiKey: z.string().min(1),
  secretKey: z.string().min(1),
  /** Absolute return URL; only checkout creation needs it (refund and capture do not). */
  callbackUrl: z.string().min(1).optional(),
  locale: z.enum(["tr", "en"]).default("tr"),
  /** Client IP sent to iyzico; a real value is required in production. */
  ip: z.string().min(1).default("127.0.0.1"),
  timeoutMs: z.number().int().min(1_000).max(60_000).default(15_000),
  /** Optional iyzico buyer/address/basket overrides; the port target only carries the amount. */
  buyer: jsonObject.optional(),
  shippingAddress: jsonObject.optional(),
  billingAddress: jsonObject.optional(),
  basketItems: z.array(jsonObject).optional(),
})

export const IYZICO_BASE_URLS = {
  sandbox: "https://sandbox-api.iyzipay.com",
  live: "https://api.iyzipay.com",
} as const

export type IyzicoArgs = z.infer<typeof iyzicoArgs>

export function readArgs(args: Readonly<Record<string, unknown>>): IyzicoArgs {
  const parsed = iyzicoArgs.safeParse(args)
  if (!parsed.success) throw new PaymentError("INVALID_INPUT", "invalid iyzico arguments")
  return parsed.data
}

export function configOf(args: IyzicoArgs, doFetch: FetchLike): IyzicoConfig {
  return {
    baseUrl: normalizeBaseUrl(IYZICO_BASE_URLS[args.mode]),
    apiKey: args.apiKey,
    secretKey: args.secretKey,
    timeoutMs: args.timeoutMs,
    fetch: doFetch,
  }
}

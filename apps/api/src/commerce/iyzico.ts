import {
  createIyzicoPaymentHandler,
  iyzicoArgs,
  iyzicoHandlerDefinition,
} from "@openmers/builtin-payment-iyzico"
import {
  type HandlerArgs,
  PAYMENT_HANDLERS,
  type PaymentHandler,
  type Platform,
  registerPaymentHandler,
  type SecretRef,
  useSecret,
} from "@openmers/core"

/** Vault addresses the handler reads; the payment method row never holds provider credentials. */
export const IYZICO_API_KEY: SecretRef = {
  scope: "global",
  scopeId: 0,
  key: "payment.iyzico.api_key",
}
export const IYZICO_SECRET_KEY: SecretRef = {
  scope: "global",
  scopeId: 0,
  key: "payment.iyzico.secret_key",
}

/**
 * Admin-facing arguments: `mode` plus the secret-free settings. `apiKey`/`secretKey` come from the
 * vault and `callbackUrl` is derived from the public origin, so none of the three is admin input.
 */
export const iyzicoAdminArgs = iyzicoArgs.omit({ apiKey: true, secretKey: true, callbackUrl: true })

const CALLBACK_PATH = "/hooks/payments/iyzico"

/** Makes admin writes accept `handler_code: "iyzico"`; safe to call from every config build. */
export function registerIyzicoHandler(): void {
  if (PAYMENT_HANDLERS.has(iyzicoHandlerDefinition.handler.code)) return
  registerPaymentHandler({ handler: iyzicoHandlerDefinition.handler, args: iyzicoAdminArgs })
}

/** Reads the two credentials just before the handler is invoked and merges them into its args. */
async function withVaultSecrets(
  platform: Platform,
  publicUrl: string | undefined,
  args: HandlerArgs,
): Promise<HandlerArgs> {
  const [apiKey, secretKey] = await Promise.all([
    useSecret(platform, IYZICO_API_KEY, (value) => value),
    useSecret(platform, IYZICO_SECRET_KEY, (value) => value),
  ])
  // Refund and capture run without the origin (worker job); checkout creation then reports it.
  const callbackUrl = publicUrl ? `${publicUrl.replace(/\/+$/, "")}${CALLBACK_PATH}` : undefined
  return { ...args, apiKey, secretKey, ...(callbackUrl ? { callbackUrl } : {}) }
}

/** The iyzico handler bound to this platform, so every call resolves fresh vault values. */
export function createIyzicoHandler(platform: Platform, publicUrl?: string): PaymentHandler {
  const base = createIyzicoPaymentHandler()
  const resolve = (args: HandlerArgs) => withVaultSecrets(platform, publicUrl, args)
  const browserReturn = base.browserReturn
  const fetchStatus = base.fetchStatus
  const capture = base.capture
  const refund = base.refund
  return {
    ...base,
    async createCheckout(ctx, target, args) {
      return base.createCheckout(ctx, target, await resolve(args))
    },
    async verifyWebhook(ctx, request, args) {
      return base.verifyWebhook(ctx, request, await resolve(args))
    },
    ...(browserReturn ? { browserReturn } : {}),
    ...(fetchStatus
      ? {
          async fetchStatus(ctx, reference, args) {
            return fetchStatus(ctx, reference, await resolve(args))
          },
        }
      : {}),
    ...(capture
      ? {
          async capture(ctx, payment, amount, args) {
            return capture(ctx, payment, amount, await resolve(args))
          },
        }
      : {}),
    ...(refund
      ? {
          async refund(ctx, payment, amount, args, opts) {
            return refund(ctx, payment, amount, await resolve(args), opts)
          },
        }
      : {}),
  }
}

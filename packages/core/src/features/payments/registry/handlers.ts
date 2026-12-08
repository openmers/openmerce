import type { z } from "zod"
import { bankTransfer, bankTransferArgs } from "../handlers/bankTransfer"
import { cashOnDelivery, cashOnDeliveryArgs } from "../handlers/cashOnDelivery"
import type { PaymentHandler } from "../port/paymentHandler"

/** A built-in payment handler plus the Zod schema of its (secret-free) `handler_args`. */
export type PaymentHandlerDefinition = {
  handler: PaymentHandler
  args: z.ZodType
}

/** A built-in eligibility checker plus the Zod schema of its (secret-free) `checker_args`. */
export type PaymentCheckerDefinition = {
  args: z.ZodType
}

const handlers = new Map<string, PaymentHandlerDefinition>(
  [
    { handler: bankTransfer, args: bankTransferArgs },
    { handler: cashOnDelivery, args: cashOnDeliveryArgs },
  ].map((def) => [def.handler.code, def] as const),
)

/** Built-in payment handlers, `code` → definition. Admin writes validate a handler code here. */
export const PAYMENT_HANDLERS: ReadonlyMap<string, PaymentHandlerDefinition> = handlers

/**
 * Adds a handler that lives outside core (a provider module wired by the app), so admin writes
 * validate it the same way as the built-ins. Registering the same code twice is a wiring error.
 */
export function registerPaymentHandler(def: PaymentHandlerDefinition): void {
  if (handlers.has(def.handler.code)) {
    throw new Error(`payment handler already registered: ${def.handler.code}`)
  }
  handlers.set(def.handler.code, def)
}

/**
 * Eligibility checkers are not built yet; the registry is deliberately empty, so `create`/`update`
 * reject any non-null `checker_code`. This mirrors the registry read rule (a method with a checker is
 * not offered until the checker is installed).
 */
export const PAYMENT_CHECKERS: ReadonlyMap<string, PaymentCheckerDefinition> = new Map()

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

/** Built-in payment handlers, `code` → definition. Admin writes validate a handler code here. */
export const PAYMENT_HANDLERS: ReadonlyMap<string, PaymentHandlerDefinition> = new Map(
  [
    { handler: bankTransfer, args: bankTransferArgs },
    { handler: cashOnDelivery, args: cashOnDeliveryArgs },
  ].map((def) => [def.handler.code, def] as const),
)

/**
 * Eligibility checkers are not built yet; the registry is deliberately empty, so `create`/`update`
 * reject any non-null `checker_code`. This mirrors the registry read rule (a method with a checker is
 * not offered until the checker is installed).
 */
export const PAYMENT_CHECKERS: ReadonlyMap<string, PaymentCheckerDefinition> = new Map()

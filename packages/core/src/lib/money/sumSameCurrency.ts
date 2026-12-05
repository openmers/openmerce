import { DomainError, registerDomainStatus } from "../../errors"

export type MoneyErrorCode = "CURRENCY_MISMATCH"

const MONEY_STATUS = { CURRENCY_MISMATCH: 422 } as const satisfies Record<MoneyErrorCode, number>
registerDomainStatus(MONEY_STATUS)

/** Expected money errors; mixed currencies are a domain error, never a silent conversion. */
export class MoneyError extends DomainError<MoneyErrorCode> {
  constructor(
    readonly code: MoneyErrorCode,
    message: string,
  ) {
    super(message, MONEY_STATUS[code])
  }
}

export type Money = { amount: number; currency: string }

/**
 * Sums `{ amount, currency }` items in minor units; every item must share the currency
 * (03-veri-kurallari: different currencies are not added). An empty list is `0`.
 */
export function sumSameCurrency(items: readonly Money[]): number {
  const first = items[0]
  if (!first) return 0
  let total = 0
  for (const item of items) {
    if (item.currency !== first.currency) {
      throw new MoneyError(
        "CURRENCY_MISMATCH",
        `para birimleri aynı toplamda kullanılamaz: ${first.currency}, ${item.currency}`,
      )
    }
    total += item.amount
  }
  return total
}

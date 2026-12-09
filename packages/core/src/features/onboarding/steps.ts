/** Store setup checklist keys, in the order the dashboard lists them. */
export const SETUP_STEP_KEYS = [
  "payment_method",
  "shipping_method",
  "product",
  "tax",
  "price_list",
  "domain",
  "email",
] as const

export type SetupStepKey = (typeof SETUP_STEP_KEYS)[number]

/** One checklist step and whether it is configured for the request channel. */
export type SetupStep = { key: SetupStepKey; done: boolean }

/** Pending keys in checklist order; pure so the query, API and tests share one rule. */
export function pendingSteps(steps: readonly SetupStep[]): SetupStepKey[] {
  return steps.filter((step) => !step.done).map((step) => step.key)
}

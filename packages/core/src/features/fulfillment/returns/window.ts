import { resolvePolicy } from "../../../config/legal-policy"
import type { ReturnSettings } from "./settings"
import { type ReturnCtx, ReturnError, type ReturnKind } from "./types"
import { computeWindow, DAY_MS, type WithdrawalLineFacts } from "./withdrawal/computeWindow"

/** The order-line fields the window needs; the caller loads them from the order snapshot. */
export type WindowLine = {
  id: number
  quantity: number
  exempt_kind: string | null
  customizes_goods: number
  digital_used: number
}

export type AssertWindowInput = {
  kind: ReturnKind
  deliveredAt: unknown
  requested: Map<number, number>
  lines: readonly WindowLine[]
  settings: ReturnSettings
  maxDaysConfigured: boolean
}

/**
 * Withdrawal: the open window is the later of the legal window and a store `maxDays` window, so
 * settings can extend but never shorten the statutory right. Other kinds use only the store window;
 * without the setting the old behaviour (no window) stands.
 */
export async function assertReturnWindow(ctx: ReturnCtx, input: AssertWindowInput): Promise<void> {
  if (input.kind !== "withdrawal") {
    const closesAt = storeWindowEnd(input)
    if (closesAt !== null && ctx.now > closesAt) {
      throw new ReturnError("WINDOW_CLOSED", "return window is closed")
    }
    return
  }
  const policy = await resolvePolicy(ctx.platform.db, ctx.channelId)
  const facts: WithdrawalLineFacts[] = input.lines.map((row) => ({
    orderLineId: row.id,
    quantity: row.quantity,
    withdrawalExempt:
      row.exempt_kind !== null && row.exempt_kind !== undefined && String(row.exempt_kind) !== "",
    customized: row.customizes_goods === 1,
    digitalEntitlementUsed: row.digital_used > 0,
  }))
  const window = computeWindow({
    policy,
    deliveredAt: input.deliveredAt == null ? null : Number(input.deliveredAt),
    now: ctx.now,
    lines: facts,
  })
  const closesAt = latest(window.closesAt, storeWindowEnd(input))
  if (closesAt !== null && ctx.now > closesAt) {
    throw new ReturnError("WINDOW_CLOSED", "withdrawal window is closed")
  }
  const selectable = new Set(window.selectableLines.map((line) => line.orderLineId))
  for (const orderLineId of input.requested.keys()) {
    if (!selectable.has(orderLineId)) {
      throw new ReturnError("INVALID_INPUT", "line is not eligible for withdrawal")
    }
  }
}

/** `maxDays` from delivery; absent setting or no delivery means no store-side close. */
function storeWindowEnd(
  input: Pick<AssertWindowInput, "deliveredAt" | "settings" | "maxDaysConfigured">,
): number | null {
  if (!input.maxDaysConfigured || input.deliveredAt == null) return null
  return Number(input.deliveredAt) + input.settings.maxDays * DAY_MS
}

function latest(a: number | null, b: number | null): number | null {
  if (a === null) return b
  if (b === null) return a
  return Math.max(a, b)
}

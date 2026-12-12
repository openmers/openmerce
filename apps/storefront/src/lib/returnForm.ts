// Return request form of an order page: which lines it offers, how it is read and its messages.
import type { OrderLineModel } from "./accountOrders"
import { ownValue } from "./ownValue"

const MAX_REASON_LENGTH = 500

/** The order lines the return form may offer: only those with units still returnable. */
export function returnableLines(lines: OrderLineModel[]): OrderLineModel[] {
  return lines.filter((line) => line.returnableQuantity > 0)
}

/** Form lines for the quantity inputs: only lines with units left, capped at that quantity. */
export function returnableFormLines(
  lines: { id: string; returnableQuantity: number }[],
): ReturnFormLine[] {
  return lines
    .filter((line) => line.returnableQuantity > 0)
    .map((line) => ({ id: line.id, quantity: line.returnableQuantity }))
}

export type ReturnFormLine = { id: string; quantity: number }
export type ReturnKind = "withdrawal" | "other"
export type ReturnFormError =
  | "no_items"
  | "invalid_quantity"
  | "quantity_too_large"
  | "invalid_kind"
  | "reason_too_long"
export type ReturnFormResult =
  | {
      ok: true
      lines: { orderLineId: string; quantity: number }[]
      kind: ReturnKind
      reason?: string
    }
  | { ok: false; error: ReturnFormError }

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

/**
 * Reads the per-line `quantity-<orderLineId>` inputs. Only lines passed in are considered, so
 * a crafted field for an unknown line is ignored. Quantity 0 means "not returned"; at least one
 * line must be greater than zero.
 */
export function parseReturnForm(formData: FormData, lines: ReturnFormLine[]): ReturnFormResult {
  const kindRaw = field(formData, "kind")
  if (kindRaw !== "withdrawal" && kindRaw !== "other") return { ok: false, error: "invalid_kind" }
  const reason = field(formData, "reason")
  if (reason.length > MAX_REASON_LENGTH) return { ok: false, error: "reason_too_long" }

  const selected: { orderLineId: string; quantity: number }[] = []
  for (const line of lines) {
    const raw = field(formData, `quantity-${line.id}`)
    if (raw === "") continue
    if (!/^\d+$/.test(raw)) return { ok: false, error: "invalid_quantity" }
    const quantity = Number(raw)
    if (quantity > line.quantity) return { ok: false, error: "quantity_too_large" }
    if (quantity > 0) selected.push({ orderLineId: line.id, quantity })
  }
  if (selected.length === 0) return { ok: false, error: "no_items" }
  return { ok: true, lines: selected, kind: kindRaw, ...(reason ? { reason } : {}) }
}

const RETURN_ERROR_MESSAGES: Record<string, string> = {
  no_items: "Select at least one item to return.",
  invalid_quantity: "Enter a whole number for each item.",
  quantity_too_large: "You can return at most the remaining quantity.",
  invalid_kind: "Choose a return type.",
  reason_too_long: "Keep the reason under 500 characters.",
  window_closed: "The return window for this order has closed.",
  returns_disabled: "Returns are not available for this order.",
  invalid_return: "This return does not match the order.",
  request_failed: "Something went wrong. Please try again in a moment.",
  reorder_failed: "Could not add the items to your cart. Please try again.",
  cancel_failed: "This order can no longer be cancelled. It may already be paid or on its way.",
}

export function returnErrorMessage(code: string | null): string | null {
  if (!code) return null
  return (
    ownValue(RETURN_ERROR_MESSAGES, code) ?? "Something went wrong. Please try again in a moment."
  )
}

export function returnStatusMessage(code: string | null): string | null {
  if (code === "order_cancelled") return "Your order has been cancelled."
  return code === "return_requested" ? "Your return request has been received." : null
}

/** API return errors keep their domain codes; anything unexpected becomes one generic message. */
export function returnErrorCode(code: string | undefined): string {
  if (code === "WINDOW_CLOSED") return "window_closed"
  if (code === "CUSTOMER_RETURNS_DISABLED") return "returns_disabled"
  if (code === "INVALID_INPUT" || code === "CONFLICT" || code === "NOT_FOUND")
    return "invalid_return"
  return "request_failed"
}

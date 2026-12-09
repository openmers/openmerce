/** Notification types and languages the admin screen edits; the API fixes the same codes. */
export type NotificationType =
  | "order_placed"
  | "order_shipped"
  | "order_delivered"
  | "return_approved"
  | "payment_pending"
  | "new_order_admin"
  | "password_reset"
  | "refund_settled"
  | "export_ready"

export type NotificationLang = "en" | "tr"

export const NOTIFICATION_TYPE_ORDER: readonly NotificationType[] = [
  "order_placed",
  "order_shipped",
  "order_delivered",
  "return_approved",
  "payment_pending",
  "new_order_admin",
  "password_reset",
  "refund_settled",
  "export_ready",
]

export const NOTIFICATION_LANGS: readonly NotificationLang[] = ["en", "tr"]

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  order_placed: "Order placed",
  order_shipped: "Order shipped",
  order_delivered: "Order delivered",
  return_approved: "Return approved",
  payment_pending: "Payment pending",
  new_order_admin: "New order (admin)",
  password_reset: "Password reset",
  refund_settled: "Refund settled",
  export_ready: "Export ready (admin)",
}

/** Password reset is the account-recovery path and an export link has no other delivery route. */
export function isTypeLocked(type: NotificationType): boolean {
  return type === "password_reset" || type === "export_ready"
}

export type TemplateDraft = { subject: string; html: string }

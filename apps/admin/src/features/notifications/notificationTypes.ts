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
  | "admin_invite"
  | "admin_password_reset"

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
  "admin_invite",
  "admin_password_reset",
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
  admin_invite: "Admin invite",
  admin_password_reset: "Admin password reset",
}

/** Password resets, admin invites and export links have no other delivery route. */
export function isTypeLocked(type: NotificationType): boolean {
  return (
    type === "password_reset" ||
    type === "export_ready" ||
    type === "admin_invite" ||
    type === "admin_password_reset"
  )
}

export type TemplateDraft = { subject: string; html: string }

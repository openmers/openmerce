/** Notification types and languages the admin screen edits; the API fixes the same codes. */
export type NotificationType =
  | "order_placed"
  | "order_cancelled"
  | "order_shipped"
  | "order_delivered"
  | "return_approved"
  | "return_rejected"
  | "payment_pending"
  | "new_order_admin"
  | "password_reset"
  | "refund_settled"
  | "export_ready"
  | "admin_invite"
  | "admin_password_reset"
  | "review_pending_admin"
  | "low_stock_admin"
  | "cart_reminder"
  | "back_in_stock"

export type NotificationLang = "en" | "tr"

export const NOTIFICATION_TYPE_ORDER: readonly NotificationType[] = [
  "order_placed",
  "order_cancelled",
  "order_shipped",
  "order_delivered",
  "return_approved",
  "return_rejected",
  "payment_pending",
  "new_order_admin",
  "password_reset",
  "refund_settled",
  "export_ready",
  "admin_invite",
  "admin_password_reset",
  "review_pending_admin",
  "low_stock_admin",
  "cart_reminder",
  "back_in_stock",
]

export const NOTIFICATION_LANGS: readonly NotificationLang[] = ["en", "tr"]

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  order_placed: "Order placed",
  order_cancelled: "Order cancelled",
  order_shipped: "Order shipped",
  order_delivered: "Order delivered",
  return_approved: "Return approved",
  return_rejected: "Return rejected",
  payment_pending: "Payment pending",
  new_order_admin: "New order (admin)",
  password_reset: "Password reset",
  refund_settled: "Refund settled",
  export_ready: "Export ready (admin)",
  admin_invite: "Admin invite",
  admin_password_reset: "Admin password reset",
  review_pending_admin: "Review pending (admin)",
  low_stock_admin: "Low stock (admin)",
  cart_reminder: "Abandoned cart reminder",
  back_in_stock: "Back in stock",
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

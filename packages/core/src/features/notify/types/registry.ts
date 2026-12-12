// Notification type registry (15-bildirimler §2): every type is declared in code with a zod data
// schema and built-in `en`/`tr` templates. A stored `notification_templates` row overrides a type;
// the built-in default is the fallback, and `en` is the last resort for an unsupported language.
import type { ZodTypeAny } from "zod"
import { adminInviteType } from "./admin_invite"
import { adminPasswordResetType } from "./admin_password_reset"
import { backInStockType } from "./back_in_stock"
import { cartReminderType } from "./cart_reminder"
import { exportReadyType } from "./export_ready"
import { lowStockAdminType } from "./low_stock_admin"
import { newOrderAdminType } from "./new_order_admin"
import { orderCancelledType } from "./order_cancelled"
import { orderDeliveredType } from "./order_delivered"
import { orderPlacedType } from "./order_placed"
import { orderShippedType } from "./order_shipped"
import { passwordResetType } from "./password_reset"
import { paymentPendingType } from "./payment_pending"
import { refundSettledType } from "./refund_settled"
import { returnApprovedType } from "./return_approved"
import { returnRejectedType } from "./return_rejected"
import { reviewPendingAdminType } from "./review_pending_admin"

export type NotificationLang = "en" | "tr"

/** Only `email` has a provider port today; SMS is declared in the schema but not delivered. */
export type NotificationChannel = "email"

export type NotificationTemplateSet = {
  subject: string
  html: string
  text: string
}

export type NotificationTypeDefinition = {
  code: string
  channels: readonly NotificationChannel[]
  dataSchema: ZodTypeAny
  defaultTemplates: Record<NotificationLang, NotificationTemplateSet>
  /** Valid data for this type; admin previews/test sends and the default templates render with it. */
  sample: unknown
  /** Marketing mail: sent only with a signed unsubscribe footer and `List-Unsubscribe` headers. */
  marketing?: true
}

export const NOTIFICATION_TYPES = {
  order_placed: orderPlacedType,
  order_cancelled: orderCancelledType,
  order_shipped: orderShippedType,
  order_delivered: orderDeliveredType,
  return_approved: returnApprovedType,
  return_rejected: returnRejectedType,
  payment_pending: paymentPendingType,
  new_order_admin: newOrderAdminType,
  password_reset: passwordResetType,
  refund_settled: refundSettledType,
  export_ready: exportReadyType,
  admin_invite: adminInviteType,
  admin_password_reset: adminPasswordResetType,
  review_pending_admin: reviewPendingAdminType,
  low_stock_admin: lowStockAdminType,
  cart_reminder: cartReminderType,
  back_in_stock: backInStockType,
} as const satisfies Record<string, NotificationTypeDefinition>

export type NotificationTypeCode = keyof typeof NOTIFICATION_TYPES

export function notificationType(code: string): NotificationTypeDefinition | undefined {
  return Object.hasOwn(NOTIFICATION_TYPES, code)
    ? NOTIFICATION_TYPES[code as NotificationTypeCode]
    : undefined
}

/** `tr`/`tr-TR` resolve to Turkish; every other value falls back to `en`. */
export function toNotificationLang(value: unknown): NotificationLang {
  return typeof value === "string" && value.toLowerCase().startsWith("tr") ? "tr" : "en"
}

export function defaultTemplates(
  type: NotificationTypeDefinition,
  lang: NotificationLang,
): NotificationTemplateSet {
  return type.defaultTemplates[lang] ?? type.defaultTemplates.en
}

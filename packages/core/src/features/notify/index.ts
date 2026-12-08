export {
  type EffectiveTemplate,
  getTemplate,
  listNotifications,
  type NotificationAdminCtx,
  NotificationAdminError,
  type NotificationAdminErrorCode,
  type NotificationList,
  type NotificationListRow,
  renderPair,
  renderPreview,
  requireType,
  resetTemplate,
  type SaveTemplateInput,
  type StoredTemplate,
  saveTemplate,
  sendTest,
  setTypeEnabled,
  type TemplateTarget,
  type TemplateView,
  type TestSendOptions,
  type TestSendResult,
  variableNames,
} from "./admin"
export { createNotifyHandlers } from "./handlers"
export { createDeliveryHandler, type DeliveryOptions } from "./handlers/delivery"
export {
  NOTIFY_SEND_TOPIC,
  notificationPublicId,
  orderPlacedHandler,
} from "./handlers/orderPlaced"
export { orderShippedHandler } from "./handlers/orderShipped"
export { refundSettledHandler } from "./handlers/refundSettled"
export { maskRecipient } from "./log/maskRecipient"
export type { EmailMessage, EmailProvider, EmailSendResult } from "./ports/email"
export type { SmsMessage, SmsProvider, SmsSendResult } from "./ports/sms"
export type { TemplateErrorCode, TemplateMode } from "./template/engine"
export { renderTemplate, TemplateError } from "./template/engine"
export {
  buildOrderPlacedData,
  buildOrderShippedData,
  buildPasswordResetData,
  buildRefundSettledData,
  defaultTemplates,
  NOTIFICATION_TYPES,
  type NotificationChannel,
  type NotificationLang,
  type NotificationTemplateSet,
  type NotificationTypeCode,
  type NotificationTypeDefinition,
  notificationType,
  type OrderPlacedData,
  type OrderPlacedSource,
  type OrderShippedData,
  type OrderShippedSource,
  orderPlacedDataSchema,
  orderPlacedSample,
  orderPlacedType,
  orderShippedDataSchema,
  orderShippedSample,
  orderShippedType,
  type PasswordResetData,
  passwordResetDataSchema,
  passwordResetSample,
  passwordResetType,
  type RefundSettledData,
  type RefundSettledSource,
  refundSettledDataSchema,
  refundSettledSample,
  refundSettledType,
  toNotificationLang,
} from "./types"

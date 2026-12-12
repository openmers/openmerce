import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin notification screen (15-bildirimler): type registry lives in code, so the codes are fixed
// here too. Only e-mail is delivered today.

const notificationTypeSchema = z.enum([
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
])
const langSchema = z.enum(["en", "tr"])

const templateTarget = z.object({ type: notificationTypeSchema, lang: langSchema })
const templateContent = z.object({
  subject: z.string().max(100_000),
  html: z.string().max(100_000),
})
const templateDraft = templateTarget.extend({
  subject: z.string().max(100_000).optional(),
  html: z.string().max(100_000).optional(),
})
const ok = z.literal(true)

/** Every type × language for the request channel, plus whether a provider can send at all. */
export const adminNotificationsList = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List notification types, languages, enabled state and stored templates.",
    }),
  )
  .output(
    z.object({
      emailConfigured: z.boolean(),
      items: z.array(
        z.object({
          type: notificationTypeSchema,
          lang: langSchema,
          channel: z.literal("email"),
          enabled: z.boolean(),
          templateStored: z.boolean(),
        }),
      ),
    }),
  )

export const adminNotificationsTemplateGet = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read one effective notification template with its default and variables.",
    }),
  )
  .input(templateTarget)
  .output(
    z.object({
      subject: z.string(),
      html: z.string(),
      default: z.object({ subject: z.string(), html: z.string() }),
      customized: z.boolean(),
      variables: z.array(z.string()),
    }),
  )

export const adminNotificationsTemplateSave = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Save a notification template after it renders against the type's sample data.",
    }),
  )
  .input(templateTarget.extend(templateContent.shape))
  .output(z.object({ ok }))

export const adminNotificationsTemplateReset = adminProcedure("settings:write")
  .meta(
    agentTool({ risk: "write", summary: "Drop a stored template and use the built-in default." }),
  )
  .input(templateTarget)
  .output(z.object({ ok }))

export const adminNotificationsPreview = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Render an unsaved or effective template with sample data; stores nothing.",
    }),
  )
  .input(templateDraft)
  .output(z.object({ subject: z.string(), html: z.string() }))

export const adminNotificationsTestSend = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "external",
      summary: "Send the template as a test e-mail to the signed-in admin only.",
    }),
  )
  .input(templateDraft)
  .output(
    z.object({
      status: z.enum(["sent", "skipped_no_provider", "failed"]),
      error: z.string().optional(),
    }),
  )

export const adminNotificationsSettingsUpdate = adminProcedure("settings:write")
  .meta(agentTool({ risk: "write", summary: "Enable or disable a notification type." }))
  .input(z.object({ type: notificationTypeSchema, enabled: z.boolean() }))
  .output(z.object({ enabled: z.boolean() }))

export const adminNotifications = {
  list: adminNotificationsList,
  templates: {
    get: adminNotificationsTemplateGet,
    save: adminNotificationsTemplateSave,
    reset: adminNotificationsTemplateReset,
  },
  preview: adminNotificationsPreview,
  testSend: adminNotificationsTestSend,
  settings: { update: adminNotificationsSettingsUpdate },
}

export type AdminNotificationsType = z.infer<typeof notificationTypeSchema>

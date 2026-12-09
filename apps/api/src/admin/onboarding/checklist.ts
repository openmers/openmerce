import { readSetupChecklist } from "@openmers/core"
import { base } from "../../orpc/base"

/**
 * `admin.onboarding.checklist`: first-run setup steps for the request channel. The e-mail provider is
 * injected from the app's notification config (not a DB row), so its presence is the cheap signal.
 */
export const checklistRoute = base.admin.onboarding.checklist.handler(async ({ context }) =>
  readSetupChecklist(context.ctx.platform, {
    channelId: context.ctx.channel.id,
    emailConfigured: Boolean(context.notify?.email),
  }),
)

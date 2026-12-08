import {
  getTemplate,
  listNotifications,
  renderPreview,
  resetTemplate,
  saveTemplate,
  sendTest,
  setTypeEnabled,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { type ApiContext, base } from "../../orpc/base"

/** The request channel and admin actor; every handler only adds its input. */
function scope(context: ApiContext) {
  return {
    platform: context.platform,
    channelId: context.ctx.channel.id,
    now: context.now,
    actor: context.ctx.actor,
    requestId: context.ctx.requestId,
  }
}

const list = base.admin.notifications.list.handler(({ context }) =>
  listNotifications(context.platform, context.ctx.channel.id, Boolean(context.notify?.email)),
)

const get = base.admin.notifications.templates.get.handler(({ input, context }) =>
  getTemplate(context.platform, {
    type: input.type,
    lang: input.lang,
    channelId: context.ctx.channel.id,
  }),
)

const save = base.admin.notifications.templates.save.handler(async ({ input, context }) => {
  await saveTemplate(scope(context), input)
  return { ok: true as const }
})

const reset = base.admin.notifications.templates.reset.handler(async ({ input, context }) => {
  await resetTemplate(scope(context), input)
  return { ok: true as const }
})

const preview = base.admin.notifications.preview.handler(async ({ input, context }) => {
  const rendered = await renderPreview(context.platform.db, {
    ...input,
    channelId: context.ctx.channel.id,
  })
  return { subject: rendered.subject, html: rendered.html }
})

const testSend = base.admin.notifications.testSend.handler(async ({ input, context }) => {
  const recipient = context.admin?.email
  if (!recipient) throw new ORPCError("UNAUTHENTICATED")
  return sendTest(
    context.platform,
    { ...input, channelId: context.ctx.channel.id },
    { email: context.notify?.email, from: context.notify?.from, recipient },
  )
})

const update = base.admin.notifications.settings.update.handler(async ({ input, context }) => {
  await setTypeEnabled(scope(context), input)
  return { enabled: input.enabled }
})

export const notificationsRouter = {
  list,
  templates: { get, save, reset },
  preview,
  testSend,
  settings: { update },
}

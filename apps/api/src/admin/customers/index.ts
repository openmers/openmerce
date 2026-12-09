import {
  anonymizeCustomer,
  getAdminCustomer,
  listAdminCustomers,
  mergeCustomers,
  previewMerge,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { notesRouter } from "./notes"
import { tagsRouter } from "./tags"
import { customerProfile, customerSummary } from "./view"

const list = base.admin.customers.list.handler(async ({ input, context }) => {
  const page = await listAdminCustomers(context.platform, {
    channelId: context.ctx.channel.id,
    ...input,
  })
  return { items: page.items.map(customerSummary), nextCursor: page.nextCursor }
})

const get = base.admin.customers.get.handler(async ({ input, context }) => {
  const customer = await getAdminCustomer(context.platform, {
    customerPublicId: input.id,
    channelId: context.ctx.channel.id,
    currency: context.ctx.currency,
  })
  if (!customer) throw new ORPCError("NOT_FOUND")
  return { customer: customerProfile(customer) }
})

/** `admin.customers.anonymize` (`customers:write`): channel-scoped GDPR erasure. */
const anonymize = base.admin.customers.anonymize.handler(async ({ input, context }) => {
  const { changed } = await anonymizeCustomer(context.ctx.platform, {
    customerPublicId: input.id,
    channelId: context.ctx.channel.id,
    now: context.ctx.now,
    requestId: context.ctx.requestId,
    actor: context.ctx.actor,
  })
  return { ok: true as const, changed }
})

/** `admin.customers.mergePreview` (`customers:read`): read-only merge report, nothing is written. */
const mergePreview = base.admin.customers.mergePreview.handler(async ({ input, context }) => {
  return previewMerge(context.platform, {
    keepPublicId: input.keepId,
    mergePublicId: input.mergeId,
    channelId: context.ctx.channel.id,
  })
})

/** `admin.customers.merge` (`customers:write`): irreversible merge of `mergeId` into `keepId`. */
const merge = base.admin.customers.merge.handler(async ({ input, context }) => {
  const { counts } = await mergeCustomers(context.ctx.platform, {
    keepPublicId: input.keepId,
    mergePublicId: input.mergeId,
    channelId: context.ctx.channel.id,
    now: context.ctx.now,
    requestId: context.ctx.requestId,
    actor: context.ctx.actor,
  })
  return { ok: true as const, counts }
})

/** Admin customers router: same shape as `contract.admin.customers`. */
export const customersRouter = {
  list,
  get,
  mergePreview,
  merge,
  anonymize,
  notes: notesRouter,
  tags: tagsRouter,
}

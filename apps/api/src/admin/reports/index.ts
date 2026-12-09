import {
  rebuildReports,
  reportLowStock,
  reportOverview,
  reportTaxSummary,
  reportTopCustomers,
  reportTopProducts,
  startReportExport,
} from "@openmers/core"
import { base } from "../../orpc/base"

/** Report reads and rebuild are always scoped to the request channel; no input carries one. */
const overview = base.admin.reports.overview.handler(({ input, context }) =>
  reportOverview(context.platform, context.ctx.channel.id, input),
)

const taxSummary = base.admin.reports.taxSummary.handler(({ input, context }) =>
  reportTaxSummary(context.platform, context.ctx.channel.id, input),
)

const topProducts = base.admin.reports.topProducts.handler(({ input, context }) =>
  reportTopProducts(context.platform, context.ctx.channel.id, {
    ...input,
    lang: context.ctx.lang,
  }),
)

const lowStock = base.admin.reports.lowStock.handler(({ input, context }) =>
  reportLowStock(context.platform, context.ctx.channel.id, {
    ...input,
    lang: context.ctx.lang,
  }),
)

const topCustomers = base.admin.reports.topCustomers.handler(({ input, context }) =>
  reportTopCustomers(context.platform, context.ctx.channel.id, input),
)

const rebuild = base.admin.reports.rebuild.handler(async ({ context }) => {
  await rebuildReports({
    platform: context.platform,
    channelId: context.ctx.channel.id,
    now: context.now,
    actor: context.ctx.actor,
    requestId: context.ctx.requestId,
  })
  return true as const
})

const startExport = base.admin.reports.export.handler(async ({ input, context }) => {
  await startReportExport(
    {
      platform: context.platform,
      channelId: context.ctx.channel.id,
      now: context.now,
      actor: context.ctx.actor,
      requestId: context.ctx.requestId,
      hasEmailProvider: Boolean(context.notify?.email),
      permissions: context.ctx.actor.permissions,
    },
    input,
  )
  return { queued: true as const }
})

export const reportsRouter = {
  overview,
  topProducts,
  lowStock,
  topCustomers,
  taxSummary,
  rebuild,
  export: startExport,
}

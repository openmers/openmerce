import { rebuildReports, reportOverview, reportTaxSummary, reportTopProducts } from "@openmers/core"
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

export const reportsRouter = { overview, topProducts, taxSummary, rebuild }

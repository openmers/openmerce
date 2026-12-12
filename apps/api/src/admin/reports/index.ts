import { contract } from "@openmers/contract"
import {
  loadLowStockThreshold,
  rebuildReports,
  reportLowStock,
  reportNewReturning,
  reportOverview,
  reportPaymentMethods,
  reportTaxSummary,
  reportTopCustomers,
  reportTopProducts,
  startReportExport,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const overview = fromContract(contract.admin.reports.overview)
const topProducts = fromContract(contract.admin.reports.topProducts)
const lowStock = fromContract(contract.admin.reports.lowStock)
const topCustomers = fromContract(contract.admin.reports.topCustomers)
const paymentMethods = fromContract(contract.admin.reports.paymentMethods)
const newReturning = fromContract(contract.admin.reports.newReturning)
const taxSummary = fromContract(contract.admin.reports.taxSummary)
const rebuild = fromContract(contract.admin.reports.rebuild)
const exportReport = fromContract(contract.admin.reports.export)

/** Admin reports (`/rpc/admin/reports/*`): reads and rebuild scoped to the request channel. */
export const reportsRoutes = new Hono<RpcEnv>()
  .post("/overview", overview.guard, overview.input, async (c) => {
    const context = c.var.rpc
    return c.json(
      await reportOverview(context.platform, context.ctx.channel.id, c.req.valid("json")),
      200,
    )
  })
  .post("/topProducts", topProducts.guard, topProducts.input, async (c) => {
    const context = c.var.rpc
    return c.json(
      await reportTopProducts(context.platform, context.ctx.channel.id, {
        ...c.req.valid("json"),
        lang: context.ctx.lang,
      }),
      200,
    )
  })
  .post("/lowStock", lowStock.guard, lowStock.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const threshold =
      input.threshold ?? (await loadLowStockThreshold(context.platform.db, context.ctx.channel.id))
    return c.json(
      await reportLowStock(context.platform, context.ctx.channel.id, {
        ...input,
        threshold,
        lang: context.ctx.lang,
      }),
      200,
    )
  })
  .post("/topCustomers", topCustomers.guard, topCustomers.input, async (c) => {
    const context = c.var.rpc
    return c.json(
      await reportTopCustomers(context.platform, context.ctx.channel.id, c.req.valid("json")),
      200,
    )
  })
  .post("/paymentMethods", paymentMethods.guard, paymentMethods.input, async (c) => {
    const context = c.var.rpc
    return c.json(
      await reportPaymentMethods(context.platform, context.ctx.channel.id, c.req.valid("json")),
      200,
    )
  })
  .post("/newReturning", newReturning.guard, newReturning.input, async (c) => {
    const context = c.var.rpc
    return c.json(
      await reportNewReturning(context.platform, context.ctx.channel.id, c.req.valid("json")),
      200,
    )
  })
  .post("/taxSummary", taxSummary.guard, taxSummary.input, async (c) => {
    const context = c.var.rpc
    return c.json(
      await reportTaxSummary(context.platform, context.ctx.channel.id, c.req.valid("json")),
      200,
    )
  })
  .post("/rebuild", rebuild.guard, rebuild.input, async (c) => {
    const context = c.var.rpc
    await rebuildReports({
      platform: context.platform,
      channelId: context.ctx.channel.id,
      now: context.now,
      actor: context.ctx.actor,
      requestId: context.ctx.requestId,
    })
    return c.json(true as const, 200)
  })
  .post("/export", exportReport.guard, exportReport.input, async (c) => {
    const context = c.var.rpc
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
      c.req.valid("json"),
    )
    return c.json({ queued: true as const }, 200)
  })

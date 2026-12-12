import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin reports (05-ticaret/16-raporlama.md sections 4 and 6). Every read is scoped to the request
// channel; the input never carries a channel. Money stays integer minor units per currency.

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const rangeInput = z.object({ from: daySchema, to: daySchema })

const totalsSchema = z.object({
  orderCount: z.number().int(),
  gross: z.number().int(),
  discount: z.number().int(),
  net: z.number().int(),
  tax: z.number().int(),
  shipping: z.number().int(),
  refundedAmount: z.number().int(),
  refundCount: z.number().int(),
})

const overviewSchema = z.object({
  from: daySchema,
  to: daySchema,
  currencies: z.array(
    z.object({
      currency: z.string(),
      current: totalsSchema,
      previous: totalsSchema,
      days: z.array(
        z.object({
          day: daySchema,
          orderCount: z.number().int(),
          gross: z.number().int(),
          refundedAmount: z.number().int(),
        }),
      ),
    }),
  ),
})

const topProductsSchema = z.object({
  from: daySchema,
  to: daySchema,
  currencies: z.array(
    z.object({
      currency: z.string(),
      items: z.array(
        z.object({
          variantPublicId: z.string().nullable(),
          productName: z.string(),
          variantName: z.string(),
          sku: z.string().nullable(),
          quantity: z.number().int(),
          netAmount: z.number().int(),
          refundedQuantity: z.number().int(),
        }),
      ),
    }),
  ),
})

const lowStockSchema = z.object({
  threshold: z.number().int().min(0).max(10_000),
  items: z.array(
    z.object({
      variantPublicId: z.string(),
      productName: z.string(),
      variantName: z.string(),
      sku: z.string().nullable(),
      available: z.number().int(),
    }),
  ),
})

const topCustomersSchema = z.object({
  from: daySchema,
  to: daySchema,
  currencies: z.array(
    z.object({
      currency: z.string(),
      items: z.array(
        z.object({
          customerPublicId: z.string(),
          displayName: z.string(),
          orderCount: z.number().int(),
          total: z.number().int(),
        }),
      ),
    }),
  ),
})

const paymentMethodsSchema = z.object({
  from: daySchema,
  to: daySchema,
  currencies: z.array(
    z.object({
      currency: z.string(),
      items: z.array(
        z.object({
          methodCode: z.string(),
          methodName: z.string(),
          orderCount: z.number().int(),
          total: z.number().int(),
        }),
      ),
    }),
  ),
})

const newReturningSchema = z.object({
  from: daySchema,
  to: daySchema,
  currencies: z.array(
    z.object({
      currency: z.string(),
      newCustomers: z.number().int(),
      newOrders: z.number().int(),
      newTotal: z.number().int(),
      returningCustomers: z.number().int(),
      returningOrders: z.number().int(),
      returningTotal: z.number().int(),
    }),
  ),
})

const taxSummarySchema = z.object({
  from: daySchema,
  to: daySchema,
  currencies: z.array(
    z.object({
      currency: z.string(),
      rates: z.array(
        z.object({
          rateBp: z.number().int(),
          salesBase: z.number().int(),
          salesTax: z.number().int(),
          refundBase: z.number().int(),
          refundTax: z.number().int(),
        }),
      ),
    }),
  ),
})

const exportInput = z.object({
  kind: z.enum(["orders", "order_lines", "customers", "stock", "products"]),
  from: daySchema.optional(),
  to: daySchema.optional(),
})

export const adminReportsOverview = adminProcedure("reports:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read daily sales totals and the previous equal-length period, per currency.",
    }),
  )
  .input(rangeInput)
  .output(overviewSchema)

export const adminReportsTopProducts = adminProcedure("reports:read")
  .meta(
    agentTool({ risk: "read", summary: "List top-selling variants by net amount, per currency." }),
  )
  .input(rangeInput.extend({ limit: z.number().int().min(1).max(50).default(10) }))
  .output(topProductsSchema)

export const adminReportsLowStock = adminProcedure("reports:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "List tracked variants at or below the low-stock threshold (the channel setting unless threshold is given), lowest first.",
    }),
  )
  .input(
    z.object({
      threshold: z.number().int().min(0).max(10_000).optional(),
      limit: z.number().int().min(1).max(100).default(50),
    }),
  )
  .output(lowStockSchema)

export const adminReportsTopCustomers = adminProcedure("reports:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List top customers by paid order total in the range, per currency.",
    }),
  )
  .input(rangeInput.extend({ limit: z.number().int().min(1).max(50).default(10) }))
  .output(topCustomersSchema)

export const adminReportsPaymentMethods = adminProcedure("reports:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Summarize paid revenue and order count by payment method in the range, per currency.",
    }),
  )
  .input(rangeInput)
  .output(paymentMethodsSchema)

export const adminReportsNewReturning = adminProcedure("reports:read")
  .meta(agentTool({ risk: "read", summary: "New vs returning customers, orders and revenue." }))
  .input(rangeInput)
  .output(newReturningSchema)

export const adminReportsTaxSummary = adminProcedure("reports:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Summarize sales and refund taxable base and tax by tax rate for the range, per currency.",
    }),
  )
  .input(rangeInput)
  .output(taxSummarySchema)

export const adminReportsRebuild = adminProcedure("settings:write")
  .meta(agentTool({ risk: "write", summary: "Rebuild every report summary row for this channel." }))
  .input(z.object({}))
  .output(z.literal(true))

export const adminReportsExport = adminProcedure("reports:read")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Queue a CSV export (orders, order lines, customers, stock or products) for this channel; the download link arrives by e-mail.",
    }),
  )
  .input(exportInput)
  .output(z.object({ queued: z.literal(true) }))

export const adminReports = {
  overview: adminReportsOverview,
  topProducts: adminReportsTopProducts,
  lowStock: adminReportsLowStock,
  topCustomers: adminReportsTopCustomers,
  paymentMethods: adminReportsPaymentMethods,
  newReturning: adminReportsNewReturning,
  taxSummary: adminReportsTaxSummary,
  rebuild: adminReportsRebuild,
  export: adminReportsExport,
}

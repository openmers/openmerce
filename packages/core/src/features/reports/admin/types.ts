import { DomainError } from "../../../errors"

// Admin report reads (05-ticaret/16-raporlama.md sections 4-6): summaries only, one row per
// currency; money stays in integer minor units and different currencies are never summed.

export type ReportTotals = {
  orderCount: number
  gross: number
  discount: number
  net: number
  tax: number
  shipping: number
  refundedAmount: number
  refundCount: number
}

export type ReportDay = {
  day: string
  orderCount: number
  gross: number
  refundedAmount: number
}

export type ReportCurrencyOverview = {
  currency: string
  current: ReportTotals
  previous: ReportTotals
  days: ReportDay[]
}

export type ReportOverview = {
  from: string
  to: string
  currencies: ReportCurrencyOverview[]
}

export type TopProductItem = {
  variantPublicId: string | null
  productName: string
  variantName: string
  sku: string | null
  quantity: number
  netAmount: number
  refundedQuantity: number
}

export type TopProductsCurrency = {
  currency: string
  items: TopProductItem[]
}

export type TopProducts = {
  from: string
  to: string
  currencies: TopProductsCurrency[]
}

export type TaxSummaryRate = {
  rateBp: number
  salesBase: number
  salesTax: number
  refundBase: number
  refundTax: number
}

export type TaxSummaryCurrency = { currency: string; rates: TaxSummaryRate[] }

export type TaxSummary = {
  from: string
  to: string
  currencies: TaxSummaryCurrency[]
}

export type LowStockItem = {
  variantPublicId: string
  productName: string
  variantName: string
  sku: string | null
  available: number
}

export type LowStock = { threshold: number; items: LowStockItem[] }

export type TopCustomerItem = {
  customerPublicId: string
  displayName: string
  orderCount: number
  total: number
}

export type TopCustomersCurrency = { currency: string; items: TopCustomerItem[] }

export type TopCustomers = {
  from: string
  to: string
  currencies: TopCustomersCurrency[]
}

export type PaymentMethodSalesItem = {
  methodCode: string
  methodName: string
  orderCount: number
  total: number
}

export type PaymentMethodSalesCurrency = { currency: string; items: PaymentMethodSalesItem[] }

export type PaymentMethodSales = {
  from: string
  to: string
  currencies: PaymentMethodSalesCurrency[]
}

export type NewReturningCurrency = {
  currency: string
  newCustomers: number
  newOrders: number
  newTotal: number
  returningCustomers: number
  returningOrders: number
  returningTotal: number
}

export type NewReturning = {
  from: string
  to: string
  currencies: NewReturningCurrency[]
}

export type ReportRangeInput = { from: string; to: string }

const STATUS = { BAD_REQUEST: 400 } as const

export class ReportAdminError extends DomainError<"BAD_REQUEST"> {
  readonly code = "BAD_REQUEST" as const
  constructor(message: string) {
    super(message, STATUS.BAD_REQUEST)
  }
}

/** Canonical empty totals so every currency carries the same shape. */
export function emptyTotals(): ReportTotals {
  return {
    orderCount: 0,
    gross: 0,
    discount: 0,
    net: 0,
    tax: 0,
    shipping: 0,
    refundedAmount: 0,
    refundCount: 0,
  }
}

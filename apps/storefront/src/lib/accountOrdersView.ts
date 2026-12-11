import type {
  OrderDetailModel,
  OrderListModel,
  ReturnSettingsModel,
  ReturnSummaryModel,
} from "./accountOrders"
import type { DownloadModel } from "./orderDownloads"

// Props and fixed response metadata for the order pages. Kept apart so the request handling stays
// small and templates get one stable shape.

export type AccountOrdersListProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  ordersPath: string
  accountPath: string
  signInPath: string
  orders: OrderListModel
}

export type AccountOrderDetailProps = OrderDetailModel & {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  ordersPath: string
  accountPath: string
  signInPath: string
  returnSettings: ReturnSettingsModel
  returns: ReturnSummaryModel[]
  returnActionPath: string
  downloads: DownloadModel[]
  idempotencyKey: string
  statusMessage: string | null
  errorMessage: string | null
}

export type AccountOrdersResult =
  | { response: Response }
  | { view: "missing"; lang: string; defaultLang: string }
  | { view: "orders"; props: AccountOrdersListProps }
  | { view: "order"; props: AccountOrderDetailProps }

/** Sandboxed HTML: the API's summary may only use inline styles and data/https images. */
export const ORDER_DOCUMENT_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy":
    "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data: https:",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex",
  "cache-control": "no-store",
} as const

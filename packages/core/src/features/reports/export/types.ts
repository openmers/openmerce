import { DomainError, registerDomainStatus } from "../../../errors"

/** Exportable data sets (05-ticaret/16-raporlama.md section 5). */
export const EXPORT_KINDS = ["orders", "order_lines", "customers", "stock", "products"] as const
export type ExportKind = (typeof EXPORT_KINDS)[number]

/** The extra read permission each kind needs, on top of `reports:read`. */
export const EXPORT_PERMISSION: Record<ExportKind, string> = {
  orders: "orders:read",
  order_lines: "orders:read",
  customers: "customers:read",
  stock: "stock:read",
  products: "products:read",
}

/** Kinds that require a `from`/`to` day range. */
export const RANGE_KINDS: ReadonlySet<ExportKind> = new Set(["orders", "order_lines"])

export function isExportKind(value: unknown): value is ExportKind {
  return typeof value === "string" && (EXPORT_KINDS as readonly string[]).includes(value)
}

export type ExportScope = "channel" | "all"

/** Export request event; the link and the CSV bytes are not part of the payload. */
export type ReportExportPayload = {
  kind: ExportKind
  channelId: number
  from?: string
  to?: string
  adminUserId: number
}

const STATUS = {
  EXPORT_BAD_REQUEST: 400,
  EXPORT_FORBIDDEN: 403,
  EXPORT_UNAVAILABLE: 500,
} as const
registerDomainStatus(STATUS)

/** Forbidden data permission or missing export configuration; both fail before any job is queued. */
export class ReportExportError extends DomainError<keyof typeof STATUS> {
  constructor(
    readonly code: keyof typeof STATUS,
    message: string,
  ) {
    super(message, STATUS[code])
  }
}

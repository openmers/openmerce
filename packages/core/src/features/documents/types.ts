import type { OrderView } from "../orders"

/** Printable documents generated from an order; the official invoice lives in the e-invoice app. */
export const documentKinds = ["order_summary", "packing_slip", "delivery_note"] as const

export type DocumentKind = (typeof documentKinds)[number]

export type DocumentResult = { html: string; filename: string }

export type DocumentInput = {
  kind: DocumentKind
  order: OrderView
  /** Customer-facing channel name printed in the header. */
  channelName: string
}

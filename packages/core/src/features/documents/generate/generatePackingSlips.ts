import type { Ctx } from "../../../ctx"
import type { OrderView } from "../../orders"
import { documentLang, labelsFor } from "../labels"
import { escapeHtml, shell } from "../render/helpers"
import { generateDocument } from "./generateDocument"

/** Each generated document's inner markup, reused verbatim so the batch page cannot drift. */
const BODY = /<body>([\s\S]*)<\/body>/i

function bodyOf(html: string): string {
  return BODY.exec(html)?.[1] ?? html
}

/** Personalized orders first; otherwise the caller's order is kept (stable partition). */
export function orderForBatch(orders: OrderView[]): OrderView[] {
  return [
    ...orders.filter((order) => order.hasPersonalization),
    ...orders.filter((order) => !order.hasPersonalization),
  ]
}

/** One slip per printed page; the last page avoids a trailing blank page. */
const PAGE_CSS =
  `.slip{page-break-after:always;break-after:page}` +
  `.slip:last-child{page-break-after:auto;break-after:auto}` +
  `.personalized{display:inline-block;margin-bottom:12px;padding:2px 8px;border:2px solid #111;` +
  `font-weight:700;font-size:11px;letter-spacing:.08em;text-transform:uppercase}`

/**
 * A single printable document with one packing slip per order. Every slip is still rendered and
 * versioned through `generateDocument`; only the pages are assembled here.
 */
export async function generatePackingSlips(
  ctx: Pick<Ctx, "platform" | "now">,
  input: { orders: OrderView[]; channelName: string },
): Promise<{ html: string }> {
  const ordered = orderForBatch(input.orders)
  const pages: string[] = []
  for (const order of ordered) {
    const { html } = await generateDocument(ctx, {
      kind: "packing_slip",
      order,
      channelName: input.channelName,
    })
    const mark = order.hasPersonalization
      ? `<div class="personalized">${escapeHtml(labelsFor(documentLang(order.lang)).personalized)}</div>`
      : ""
    pages.push(`<article class="slip">${mark}${bodyOf(html)}</article>`)
  }
  const lang = documentLang(ordered[0]?.lang)
  return { html: shell(lang, "Packing slips", pages.join(""), PAGE_CSS) }
}

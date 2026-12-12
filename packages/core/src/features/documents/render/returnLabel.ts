import type { OrderView } from "../../orders"
import { documentLang, labelsFor } from "../labels"
import { addressLines, escapeHtml, isoDate, shell } from "./helpers"

/** The return fields the label prints; structurally a subset of the returns feature's view. */
export type ReturnLabelInput = {
  publicId: string
  returnCode: string | null
  state: string
  reason: string | null
  createdAt: number
  lines: { orderLinePublicId: string; quantity: number }[]
}

/**
 * Return label: what is coming back and from whom, for the parcel or the warehouse desk. There is
 * no store address setting yet, so no return-to block is printed.
 */
export function returnLabelHtml(ret: ReturnLabelInput, order: OrderView, channelName: string) {
  const lang = documentLang(order.lang)
  const l = labelsFor(lang)
  const byId = new Map(order.lines.map((line) => [line.publicId, line]))
  const rows = ret.lines
    .map((item) => {
      const line = byId.get(item.orderLinePublicId)
      return (
        `<tr><td>${escapeHtml(line?.name ?? item.orderLinePublicId)}</td>` +
        `<td>${line?.sku ? escapeHtml(line.sku) : ""}</td>` +
        `<td class="num">${item.quantity}</td></tr>`
      )
    })
    .join("")
  const code = ret.returnCode ?? ret.publicId
  const customer = addressLines(order.shippingAddress)
  const body =
    `<header><div><div class="brand">${escapeHtml(channelName)}</div>` +
    `<h1>${escapeHtml(l.returnLabel)}</h1>` +
    `<div class="meta">${escapeHtml(l.returnNumber)} ${escapeHtml(code)} · ` +
    `${escapeHtml(l.order)} #${escapeHtml(order.number)} · ` +
    `${escapeHtml(l.date)} ${isoDate(ret.createdAt)}</div>` +
    `<div class="meta">${escapeHtml(l.status)}: ${escapeHtml(ret.state)}</div>` +
    `</div></header>` +
    (customer
      ? `<section class="address"><h2>${escapeHtml(l.customer)}</h2>${customer}</section>`
      : "") +
    `<table><thead><tr>` +
    `<th>${escapeHtml(l.item)}</th><th>${escapeHtml(l.sku)}</th>` +
    `<th class="num">${escapeHtml(l.qty)}</th>` +
    `</tr></thead><tbody>${rows}</tbody></table>` +
    `<section class="address"><h2>${escapeHtml(l.reason)}</h2>` +
    `${escapeHtml(ret.reason ?? "-")}</section>`
  return shell(lang, `${l.returnLabel} ${code}`, body)
}

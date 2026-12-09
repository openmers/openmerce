import type { OrderView } from "../../orders"
import { documentLang, labelsFor } from "../labels"
import { escapeHtml, header, personalizationLines, shell, shipToBlock } from "./helpers"

/** Delivery note: packing-slip content plus a signature and delivery-date block. */
export function deliveryNoteHtml(order: OrderView, channelName: string): string {
  const lang = documentLang(order.lang)
  const l = labelsFor(lang)
  const rows = order.lines
    .map(
      (line) =>
        `<tr><td>${escapeHtml(line.name)}${personalizationLines(line.personalization)}</td>` +
        `<td>${line.sku ? escapeHtml(line.sku) : ""}</td>` +
        `<td class="num">${line.quantity}</td></tr>`,
    )
    .join("")
  const sign =
    `<div class="sign"><div>${escapeHtml(l.deliveryDate)}</div>` +
    `<div>${escapeHtml(l.signature)}</div></div>`
  const body =
    header(l.deliveryNote, order, channelName, l) +
    shipToBlock(order, l) +
    `<table><thead><tr>` +
    `<th>${escapeHtml(l.item)}</th><th>${escapeHtml(l.sku)}</th>` +
    `<th class="num">${escapeHtml(l.qty)}</th>` +
    `</tr></thead><tbody>${rows}</tbody></table>` +
    sign
  return shell(lang, `${l.deliveryNote} ${order.number}`, body)
}

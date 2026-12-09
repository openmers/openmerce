import type { OrderView } from "../../orders"
import { documentLang, type Labels, labelsFor } from "../labels"
import { escapeHtml, header, money, personalizationLines, shell, shipToBlock } from "./helpers"

function lineRows(order: OrderView, price: (minor: number) => string): string {
  return order.lines
    .map((line) => {
      const total = line.unitPriceGross * line.quantity
      return (
        `<tr><td>${escapeHtml(line.name)}` +
        `${personalizationLines(line.personalization)}</td>` +
        `<td>${line.sku ? escapeHtml(line.sku) : ""}</td>` +
        `<td class="num">${line.quantity}</td>` +
        `<td class="num">${price(line.unitPriceGross)}</td>` +
        `<td class="num">${price(total)}</td></tr>`
      )
    })
    .join("")
}

function totals(order: OrderView, l: Labels, price: (minor: number) => string): string {
  const row = (label: string, value: string) => `<dt>${escapeHtml(label)}</dt><dd>${value}</dd>`
  return (
    `<dl>` +
    row(l.discount, price(order.discountTotal)) +
    row(l.shipping, price(order.shippingTotal)) +
    row(l.tax, price(order.taxTotal)) +
    `<dt><strong>${escapeHtml(l.total)}</strong></dt><dd><strong>${price(order.totalGross)}</strong></dd>` +
    `</dl>`
  )
}

/** Order summary: priced lines plus the order totals. */
export function orderSummaryHtml(order: OrderView, channelName: string): string {
  const lang = documentLang(order.lang)
  const l = labelsFor(lang)
  const price = money(lang, order.currency)
  const body =
    header(l.orderSummary, order, channelName, l) +
    shipToBlock(order, l) +
    `<table><thead><tr>` +
    `<th>${escapeHtml(l.item)}</th><th>${escapeHtml(l.sku)}</th>` +
    `<th class="num">${escapeHtml(l.qty)}</th>` +
    `<th class="num">${escapeHtml(l.unitPrice)}</th>` +
    `<th class="num">${escapeHtml(l.lineTotal)}</th>` +
    `</tr></thead><tbody>${lineRows(order, price)}</tbody></table>` +
    totals(order, l, price)
  return shell(lang, `${l.orderSummary} ${order.number}`, body)
}

import { escapeHtml } from "../../../lib/html"
import { formatPrice } from "../../../lib/money"
import type { OrderView } from "../../orders"
import type { DocumentLang, Labels } from "../labels"

const LOCALE: Record<DocumentLang, string> = { en: "en-US", tr: "tr-TR" }

export { escapeHtml }

/** Standalone print document: its own `@page`/table CSS, not the admin app's stylesheet. */
export function shell(lang: DocumentLang, title: string, body: string, extraCss = ""): string {
  return (
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${escapeHtml(title)}</title><style>` +
    `@page{margin:16mm}*{box-sizing:border-box}` +
    `body{margin:0;font:13px/1.45 Arial,Helvetica,sans-serif;color:#111}` +
    `header{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #111;` +
    `padding-bottom:12px;margin-bottom:24px}h1{font-size:22px;margin:0}.brand{font-weight:700;font-size:16px}` +
    `.meta{color:#444;margin-top:4px}h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;` +
    `color:#555;margin:0 0 6px}.address{margin-bottom:24px}` +
    `table{width:100%;border-collapse:collapse;margin-bottom:24px}` +
    `th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top}` +
    `th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#555}` +
    `td.num,th.num{text-align:right;white-space:nowrap}` +
    `.personalization{color:#555;font-size:12px;margin-top:2px}` +
    `dl{margin:0;width:auto;margin-left:auto}dt{float:left;clear:both;width:9em;color:#555}` +
    `dd{margin:0 0 4px 9em;text-align:right}` +
    `.sign{display:flex;gap:48px;margin-top:48px}.sign div{flex:1;border-top:1px solid #111;padding-top:6px}` +
    extraCss +
    `</style></head><body>${body}</body></html>`
  )
}

export function money(lang: DocumentLang, currency: string): (minor: number) => string {
  return (minor) => formatPrice(minor, currency, LOCALE[lang])
}

/** Deterministic calendar date (UTC), so a reprint on another machine shows the same day. */
export function isoDate(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10)
}

const ADDRESS_FIELDS = [
  (a: Record<string, unknown>) => [a.firstName, a.lastName].filter(Boolean).join(" "),
  (a: Record<string, unknown>) => a.company,
  (a: Record<string, unknown>) => a.addressLine1,
  (a: Record<string, unknown>) => a.addressLine2,
  (a: Record<string, unknown>) =>
    [a.postalCode, a.city, a.region, a.district].filter(Boolean).join(" "),
  (a: Record<string, unknown>) => a.country,
  (a: Record<string, unknown>) => a.phone,
]

/** Address snapshot → escaped lines; unknown or missing fields simply do not print. */
export function addressLines(address: Record<string, unknown> | null): string {
  if (!address) return ""
  return ADDRESS_FIELDS.map((pick) => pick(address))
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((line) => line.length > 0)
    .map((line) => escapeHtml(line))
    .join("<br>")
}

/** `label: value` for each personalization field, always as escaped plain text. */
export function personalizationLines(value: Record<string, unknown> | null): string {
  if (!value) return ""
  return Object.entries(value)
    .filter(([, field]) => field !== null && field !== undefined && field !== "")
    .map(([label, field]) => {
      const text = typeof field === "object" ? JSON.stringify(field) : String(field)
      return `<div class="personalization">${escapeHtml(label)}: ${escapeHtml(text)}</div>`
    })
    .join("")
}

export function header(title: string, order: OrderView, channelName: string, l: Labels): string {
  const number = escapeHtml(order.number)
  return (
    `<header><div><div class="brand">${escapeHtml(channelName)}</div>` +
    `<h1>${escapeHtml(title)}</h1>` +
    `<div class="meta">${escapeHtml(l.order)} #${number} · ${escapeHtml(l.date)} ${isoDate(order.placedAt)}</div>` +
    `</div></div></header>`
  )
}

export function shipToBlock(order: OrderView, l: Labels): string {
  const lines = addressLines(order.shippingAddress)
  if (!lines) return ""
  return `<section class="address"><h2>${escapeHtml(l.shipTo)}</h2>${lines}</section>`
}

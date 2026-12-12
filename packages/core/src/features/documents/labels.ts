export type DocumentLang = "en" | "tr"

export type Labels = {
  orderSummary: string
  packingSlip: string
  deliveryNote: string
  shipTo: string
  order: string
  date: string
  item: string
  sku: string
  qty: string
  unitPrice: string
  lineTotal: string
  discount: string
  shipping: string
  tax: string
  personalized: string
  total: string
  signature: string
  deliveryDate: string
  returnLabel: string
  returnNumber: string
  customer: string
  reason: string
  status: string
}

const EN: Labels = {
  orderSummary: "Order summary",
  packingSlip: "Packing slip",
  deliveryNote: "Delivery note",
  shipTo: "Ship to",
  order: "Order",
  date: "Date",
  item: "Item",
  sku: "SKU",
  qty: "Qty",
  unitPrice: "Unit price",
  lineTotal: "Line total",
  discount: "Discount",
  shipping: "Shipping",
  tax: "Tax (included)",
  personalized: "Personalized",
  total: "Total",
  signature: "Signature",
  deliveryDate: "Delivery date",
  returnLabel: "Return label",
  returnNumber: "Return",
  customer: "Customer",
  reason: "Reason",
  status: "Status",
}

const TR: Labels = {
  orderSummary: "Sipariş özeti",
  packingSlip: "Paketleme listesi",
  deliveryNote: "Teslimat fişi",
  shipTo: "Teslimat adresi",
  order: "Sipariş",
  date: "Tarih",
  item: "Ürün",
  sku: "Stok kodu",
  qty: "Adet",
  unitPrice: "Birim fiyat",
  lineTotal: "Satır tutarı",
  discount: "İndirim",
  shipping: "Kargo",
  tax: "Vergi (dahil)",
  personalized: "Kişiselleştirilmiş",
  total: "Toplam",
  signature: "İmza",
  deliveryDate: "Teslim tarihi",
  returnLabel: "İade etiketi",
  returnNumber: "İade",
  customer: "Müşteri",
  reason: "Neden",
  status: "Durum",
}

const CATALOG: Record<DocumentLang, Labels> = { en: EN, tr: TR }

/** Order language wins; anything other than `tr` falls back to `en`. */
export function documentLang(lang: string | null | undefined): DocumentLang {
  return typeof lang === "string" && lang.toLowerCase().startsWith("tr") ? "tr" : "en"
}

export function labelsFor(lang: DocumentLang): Labels {
  return CATALOG[lang]
}

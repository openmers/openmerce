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
}

const CATALOG: Record<DocumentLang, Labels> = { en: EN, tr: TR }

/** Order language wins; anything other than `tr` falls back to `en`. */
export function documentLang(lang: string | null | undefined): DocumentLang {
  return typeof lang === "string" && lang.toLowerCase().startsWith("tr") ? "tr" : "en"
}

export function labelsFor(lang: DocumentLang): Labels {
  return CATALOG[lang]
}

import type { ShopClient } from "./api"
import { ownValue } from "./ownValue"
import { type PersonalizationLine, personalizationLines } from "./personalizationValues"
import { formatPrice } from "./present"

export type CartData = NonNullable<Awaited<ReturnType<ShopClient["cart"]["get"]>>["cart"]>

// Presentation model for the cart page: money is rendered here, the template only prints strings.

export type CartLineModel = {
  variant: string
  lineKey: string
  name: string
  sku: string
  quantity: number
  personalization: PersonalizationLine[]
  unitPriceText: string
  lineTotalText: string
  available: boolean
}
export type CartCouponModel = { code: string }
export type CartTotalsModel = {
  subtotalText: string
  discountText: string
  shippingText: string
  taxText: string
  totalText: string
}
export type CartModel = {
  lines: CartLineModel[]
  coupons: CartCouponModel[]
  totals: CartTotalsModel
}

/** `shop.cart.get` data → cart page model; `null` is the empty state. */
export function toCartModel(data: CartData | null): CartModel | null {
  if (!data) return null
  const money = (minor: number) => formatPrice(minor, data.currency)
  return {
    lines: data.lines.map((line) => ({
      variant: line.variant,
      lineKey: line.lineKey,
      name: line.name,
      sku: line.sku,
      quantity: line.quantity,
      personalization: personalizationLines(line.personalization, line.images),
      unitPriceText: money(line.unitPrice),
      lineTotalText: money(line.gross),
      available: line.available,
    })),
    coupons: data.couponCodes.map((code) => ({ code })),
    totals: {
      subtotalText: money(data.totals.subtotal),
      discountText: money(data.totals.discount),
      shippingText: money(data.totals.shipping),
      taxText: money(data.totals.tax),
      totalText: money(data.totals.gross),
    },
  }
}

/** Known failure codes from `runCartAction`; query text is never echoed, unknown codes get a generic line. */
const CART_ERROR_MESSAGES: Record<string, string> = {
  add_failed: "Could not add the item to your cart.",
  update_failed: "Could not update the cart.",
  remove_failed: "Could not remove the item.",
  coupon_failed: "That coupon code was not accepted.",
  personalization_failed: "Check the personalization fields and try again.",
  invalid_quantity: "Enter a quantity between 1 and 9999.",
  unknown_action: "That cart action is not supported.",
}

export function cartErrorMessage(code: string | null): string | null {
  if (!code) return null
  return ownValue(CART_ERROR_MESSAGES, code) ?? "Something went wrong. Please try again."
}

/**
 * "Buy again" outcome encoded in the cart URL after the reorder redirect: tells the shopper which
 * order lines could not be re-added (gone, inactive, out of stock or invalid personalization).
 */
export function reorderNotice(searchParams: URLSearchParams): string | null {
  if (searchParams.get("reordered") !== "1") return null
  // Only a count travels in the URL: free text there would let a crafted link write the notice.
  const skipped = Number(searchParams.get("skipped"))
  if (!Number.isInteger(skipped) || skipped < 1)
    return "Items from your order were added to your cart."
  const items = skipped === 1 ? "1 item" : `${Math.min(skipped, 999)} items`
  return `${items} from your order could not be added to your cart.`
}

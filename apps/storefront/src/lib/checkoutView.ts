import type { CartData, CartModel } from "./cartView"
import { toCartModel } from "./cartView"
import type { CheckoutErrorCode } from "./checkout"
import { formatPrice } from "./present"

// Presentation model for the checkout page: money and dates are rendered here, the template only
// prints strings. Address values are prefilled from the cart but stay plain strings.

export type CheckoutAddressModel = {
  firstName: string
  lastName: string
  company: string
  addressLine1: string
  addressLine2: string
  city: string
  region: string
  district: string
  postalCode: string
  country: string
  phone: string
  taxId: string
  taxIdType: string
}

export type CheckoutShippingModel = {
  id: string
  name: string
  amountText: string
  selected: boolean
}
export type CheckoutPaymentModel = { code: string; name: string }

export type CheckoutModel = {
  summary: CartModel
  email: string
  address: CheckoutAddressModel
  /** Empty values when the billing address is the same as the shipping address. */
  billing: CheckoutAddressModel
  hasBillingAddress: boolean
  shippingOptions: CheckoutShippingModel[]
  paymentMethods: CheckoutPaymentModel[]
  version: number
}

export type InstructionsModel = {
  bankName: string | null
  accountName: string | null
  iban: string | null
  reference: string | null
  amountText: string | null
  expiresText: string | null
}

export type CheckoutProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  checkoutPath: string
  cartPath: string
  idempotencyKey: string
  errorMessage: string | null
  checkout: CheckoutModel | null
  state: "form" | "pending" | "placed"
  instructions: InstructionsModel | null
  orderNumber: string | null
}

export type CheckoutReturnStatus = "placed" | "pending" | "failed" | "not_found"

export type CheckoutReturnProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  status: CheckoutReturnStatus
  orderNumber: string | null
  reservation: string
  returnPath: string
  checkoutPath: string
  cartPath: string
}

const ADDRESS_KEYS = [
  "firstName",
  "lastName",
  "company",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "district",
  "postalCode",
  "country",
  "phone",
  "taxId",
  "taxIdType",
] as const

function text(record: Record<string, unknown> | null, key: string): string {
  const value = record?.[key]
  return typeof value === "string" ? value : ""
}

/** `shop.cart.get` data → checkout form model; `null` when the cart has no lines. */
export function toCheckoutModel(data: CartData | null): CheckoutModel | null {
  if (!data || data.lines.length === 0) return null
  const summary = toCartModel(data)
  if (!summary) return null
  const address = {} as CheckoutAddressModel
  const billing = {} as CheckoutAddressModel
  for (const key of ADDRESS_KEYS) {
    address[key] = text(data.shippingAddress, key)
    billing[key] = text(data.billingAddress, key)
  }
  return {
    summary,
    email: data.email ?? "",
    address,
    billing,
    hasBillingAddress: data.billingAddress !== null,
    shippingOptions: data.shippingOptions.map((option) => ({
      id: option.id,
      name: option.name,
      amountText: formatPrice(option.amount, data.currency),
      selected: option.id === data.shippingMethod,
    })),
    paymentMethods: data.paymentMethods.map((method) => ({
      code: method.code,
      name: method.name,
    })),
    version: data.version,
  }
}

function dateText(milliseconds: number): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(milliseconds))
}

/** Bank-transfer `instructions` (the only pending method) → labelled strings. Unknown keys are ignored. */
export function toInstructionsModel(raw: Record<string, unknown>): InstructionsModel {
  const string = (value: unknown) =>
    typeof value === "string" && value.trim().length > 0 ? value : null
  const amount = typeof raw.amount === "number" ? raw.amount : null
  const currency = typeof raw.currency === "string" ? raw.currency : null
  const expiresAt = typeof raw.expiresAt === "number" ? raw.expiresAt : null
  return {
    bankName: string(raw.bankName),
    accountName: string(raw.accountName),
    iban: string(raw.iban),
    reference: string(raw.reference),
    amountText: amount !== null && currency ? formatPrice(amount, currency) : null,
    expiresText: expiresAt !== null ? dateText(expiresAt) : null,
  }
}

/** Known checkout failures; unknown codes fall back to a generic line (query text is never echoed). */
const CHECKOUT_ERROR_MESSAGES: Record<CheckoutErrorCode, string> = {
  cart_empty: "Your cart is empty. Add an item before checking out.",
  cart_changed: "Your cart changed. Please review it and try again.",
  email_required: "Enter your email address.",
  address_invalid: "Check the address fields and try again.",
  billing_invalid: "Check the billing address fields and try again.",
  shipping_failed: "Could not save the shipping method.",
  payment_failed: "That payment method is not available right now.",
  terms_required: "Accept the terms to place your order.",
  checkout_failed: "Your order could not be placed. Please try again.",
}

export function checkoutErrorMessage(code: string | null): string | null {
  if (!code) return null
  // Own keys only: the code comes from the query string.
  if (Object.hasOwn(CHECKOUT_ERROR_MESSAGES, code))
    return CHECKOUT_ERROR_MESSAGES[code as CheckoutErrorCode]
  return "Something went wrong. Please try again."
}

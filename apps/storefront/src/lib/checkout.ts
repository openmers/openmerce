import { RpcError } from "@openmers/contract/client"
import type { ShopClient } from "./api"

// JS-free checkout mutations. `runCheckoutAction` is pure orchestration over the step forms and the
// shop client, so every step and every reserve outcome is unit-tested without Astro.

export type CheckoutErrorCode =
  | "cart_empty"
  | "cart_changed"
  | "email_required"
  | "address_invalid"
  | "billing_invalid"
  | "shipping_failed"
  | "payment_failed"
  | "terms_required"
  | "checkout_failed"

export type CheckoutActionResult =
  | { kind: "redirect"; location: string }
  | { kind: "pending"; instructions: Record<string, unknown> }
  | { kind: "placed"; orderNumber: string }
  | { kind: "error"; code: CheckoutErrorCode; location: string }

export type CheckoutActionContext = {
  checkoutPath: string
  cartPath: string
  /** Headers merged into each API request; the reserve step writes the `Idempotency-Key` here. */
  headers: Record<string, string>
}

type AddressInput = {
  firstName?: string
  lastName?: string
  company?: string
  addressLine1: string
  addressLine2?: string
  city: string
  region?: string
  district?: string
  postalCode?: string
  country: string
  phone?: string
  taxId?: string
  taxIdType?: string
}

/** Optional address fields are omitted when blank, never sent as `""`. */
const OPTIONAL_ADDRESS_FIELDS = [
  "firstName",
  "lastName",
  "company",
  "addressLine2",
  "region",
  "district",
  "postalCode",
  "phone",
  "taxId",
  "taxIdType",
] as const

/** Every billing field, used to tell an untouched section apart from a partially filled one. */
const BILLING_FIELDS = ["addressLine1", "city", "country", ...OPTIONAL_ADDRESS_FIELDS] as const

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

function intField(formData: FormData, name: string): number | undefined {
  const raw = field(formData, name)
  return /^\d+$/.test(raw) ? Number(raw) : undefined
}

function addressInput(formData: FormData, prefix = ""): AddressInput | null {
  const read = (name: string) => field(formData, `${prefix}${name}`)
  const addressLine1 = read("addressLine1")
  const city = read("city")
  const country = read("country").toUpperCase()
  if (!addressLine1 || !city || !/^[A-Z]{2}$/.test(country)) return null
  const address: AddressInput = { addressLine1, city, country }
  for (const key of OPTIONAL_ADDRESS_FIELDS) {
    const value = read(key)
    if (value) address[key] = value
  }
  return address
}

/**
 * `null`: the section is empty, so billing stays equal to shipping.
 * `"invalid"`: some billing fields are filled but the required address is incomplete.
 */
function billingAddressInput(formData: FormData): AddressInput | null | "invalid" {
  const touched = BILLING_FIELDS.some((key) => field(formData, `billing_${key}`) !== "")
  if (!touched) return null
  return addressInput(formData, "billing_") ?? "invalid"
}

/** Only `https:` or localhost `http:` provider URLs are followed (no open redirect to other schemes). */
export function safeRedirectUrl(raw: string): string | null {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol === "https:") return url.toString()
  const local =
    url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]"
  if (url.protocol === "http:" && local) return url.toString()
  return null
}

function fail(context: CheckoutActionContext, code: CheckoutErrorCode): CheckoutActionResult {
  return { kind: "error", code, location: `${context.checkoutPath}?error=${code}` }
}

function mapError(error: unknown, fallback: CheckoutErrorCode): CheckoutErrorCode {
  if (!(error instanceof RpcError)) return fallback
  if (error.code === "CART_CHANGED") return "cart_changed"
  if (error.code === "NOT_FOUND") return "cart_empty"
  if (error.code === "TERMS_REQUIRED") return "terms_required"
  return fallback
}

async function setAddress(
  formData: FormData,
  api: ShopClient,
  context: CheckoutActionContext,
): Promise<CheckoutActionResult> {
  const email = field(formData, "email")
  if (!email) return fail(context, "email_required")
  const shipping = addressInput(formData)
  if (!shipping) return fail(context, "address_invalid")
  const billing = billingAddressInput(formData)
  if (billing === "invalid") return fail(context, "billing_invalid")
  try {
    await api.cart.setAddress({ shipping, ...(billing ? { billing } : {}), email })
    return { kind: "redirect", location: context.checkoutPath }
  } catch (error) {
    return fail(context, mapError(error, "address_invalid"))
  }
}

async function setShipping(
  formData: FormData,
  api: ShopClient,
  context: CheckoutActionContext,
): Promise<CheckoutActionResult> {
  const method = field(formData, "method")
  if (!method) return fail(context, "shipping_failed")
  try {
    await api.cart.setShippingMethod({ method })
    return { kind: "redirect", location: context.checkoutPath }
  } catch (error) {
    return fail(context, mapError(error, "shipping_failed"))
  }
}

async function placeOrder(
  formData: FormData,
  api: ShopClient,
  context: CheckoutActionContext,
): Promise<CheckoutActionResult> {
  const paymentMethod = field(formData, "paymentMethod")
  if (!paymentMethod) return fail(context, "payment_failed")
  // The render-time key makes a double submit land on the same reservation.
  const idempotencyKey = field(formData, "idempotencyKey") || crypto.randomUUID()
  context.headers["Idempotency-Key"] = idempotencyKey
  const version = intField(formData, "version")
  const note = field(formData, "note")
  // Consents arrive as repeated checkbox values; the server decides which ones are required.
  const consents = formData
    .getAll("consents")
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter(Boolean)
  try {
    const result = await api.checkout.reserve({
      paymentMethod,
      ...(note ? { note } : {}),
      ...(consents.length > 0 ? { consents } : {}),
      ...(version === undefined ? {} : { version }),
    })
    if (result.next.kind === "redirect") {
      const location = safeRedirectUrl(result.next.url)
      return location ? { kind: "redirect", location } : fail(context, "payment_failed")
    }
    if (result.next.kind === "pending") {
      return { kind: "pending", instructions: result.next.instructions }
    }
    return { kind: "placed", orderNumber: result.order?.number ?? "" }
  } catch (error) {
    return fail(context, mapError(error, "checkout_failed"))
  }
}

/** Runs one checkout step and returns the next action for the page (redirect, render or error). */
export async function runCheckoutAction(
  formData: FormData,
  api: ShopClient,
  context: CheckoutActionContext,
): Promise<CheckoutActionResult> {
  const action = field(formData, "action")
  if (action === "address") return setAddress(formData, api, context)
  if (action === "shipping") return setShipping(formData, api, context)
  if (action === "place") return placeOrder(formData, api, context)
  return fail(context, "checkout_failed")
}

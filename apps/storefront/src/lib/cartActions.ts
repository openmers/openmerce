import { RpcError } from "@openmers/contract/client"
import type { ShopClient } from "./api"
import { createShopApi, getChannelInfo } from "./api"
import { personalizationFromFormData } from "./personalization"
import {
  MAX_UPLOAD_BODY,
  UploadRefused,
  uploadPersonalizationImages,
} from "./personalizationUpload"
import { buildPath, parsePath } from "./routes"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// Cart mutations for the JS-free storefront. `runCartAction` is pure orchestration over FormData and
// the shop client, so it is unit-tested without Astro; `handleCartPost` adapts it to a request.

export type CartErrorCode =
  | "add_failed"
  | "update_failed"
  | "remove_failed"
  | "coupon_failed"
  | "personalization_failed"
  | "invalid_quantity"
  | "unknown_action"

// The API refuses a bad or disallowed personalization; surface it apart from a generic add failure.
// The API reports a refused field as INVALID_INPUT with the field key in `data`.
function isPersonalizationError(error: unknown): boolean {
  if (!(error instanceof RpcError) || error.code !== "INVALID_INPUT") return false
  return typeof (error.data as { key?: unknown } | undefined)?.key === "string"
}

const FAILURES = {
  add: "add_failed",
  update: "update_failed",
  remove: "remove_failed",
} as const

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

/** Integer 1..9999; anything else is a bad quantity. */
function parseQuantity(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null
  const quantity = Number(value.trim())
  return quantity >= 1 && quantity <= 9999 ? quantity : null
}

/** Runs one cart action and returns the redirect target (cart path or `?error=<known code>`). */
export async function runCartAction(
  formData: FormData,
  api: ShopClient,
  cartPath: string,
): Promise<string> {
  const fail = (code: CartErrorCode) => `${cartPath}?error=${code}`
  const action = field(formData, "action")

  if (action === "add" || action === "update" || action === "remove") {
    const variant = field(formData, "variant")
    const lineKey = field(formData, "lineKey")
    // A line without personalization has an empty lineKey, which is a valid value.
    if (!variant) return fail(FAILURES[action])
    try {
      if (action === "remove") {
        await api.cart.removeLine({ variant, lineKey })
      } else {
        const quantity = parseQuantity(formData.get("quantity"))
        if (quantity === null) return fail("invalid_quantity")
        if (action === "add") {
          const images = await uploadPersonalizationImages(formData, api)
          const fields = { ...personalizationFromFormData(formData), ...images }
          const personalization = Object.keys(fields).length > 0 ? fields : undefined
          await api.cart.addLine({
            variant,
            quantity,
            ...(personalization ? { personalization } : {}),
          })
        } else await api.cart.updateLine({ variant, lineKey, quantity })
      }
      return cartPath
    } catch (error) {
      if (action === "add" && (error instanceof UploadRefused || isPersonalizationError(error))) {
        return fail("personalization_failed")
      }
      return fail(FAILURES[action])
    }
  }

  if (action === "coupon-apply" || action === "coupon-remove") {
    const code = field(formData, "code")
    if (!code) return fail("coupon_failed")
    try {
      if (action === "coupon-apply") await api.cart.applyCoupon({ code })
      else await api.cart.removeCoupon({ code })
      return cartPath
    } catch {
      return fail("coupon_failed")
    }
  }

  return fail("unknown_action")
}

export type CartPostContext = VisitorContext & {
  request: Request
  url: URL
}

/**
 * Intercepts a POST to the localized cart path, runs the action and returns a 303 back to the cart
 * (with every `Set-Cookie` the API set). Returns `null` for any other request so the page renders.
 */
export async function handleCartPost(context: CartPostContext): Promise<Response | null> {
  if (context.request.method !== "POST") return null
  const info = await getChannelInfo()
  const parsed = parsePath(context.url.pathname, {
    defaultLang: info.defaultLang,
    langs: info.langs,
  })
  if (!parsed || "redirect" in parsed || parsed.section !== "cart" || parsed.slug) return null

  // Image files ride on a multipart body: read it only when it declares a bounded size.
  const sent = context.request.headers
  const multipart = sent.get("content-type")?.startsWith("multipart/") ?? false
  const length = Number(sent.get("content-length") ?? (multipart ? Number.NaN : 0))
  if (!(length <= MAX_UPLOAD_BODY)) {
    return new Response("Request too large", {
      status: 413,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  }
  const visitor = visitorFrom(context)
  const api = createShopApi(parsed.lang, visitor)
  const formData = await context.request.formData()
  const cartPath = buildPath({ lang: parsed.lang, section: "cart" }, info.defaultLang)
  const location = await runCartAction(formData, api, cartPath)

  const headers = new Headers({ location, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  return new Response(null, { status: 303, headers })
}

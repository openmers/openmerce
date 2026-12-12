import { RpcError } from "@openmers/contract/client"
import { type ChannelInfo, createShopApi, getChannelInfo } from "./api"
import type { CheckoutActionContext } from "./checkout"
import { runCheckoutAction } from "./checkout"
import { type CheckoutKind, type CheckoutRoute, resolveCheckoutRoute } from "./checkoutRoutes"
import {
  type CheckoutProps,
  type CheckoutReturnProps,
  checkoutErrorMessage,
  toCheckoutModel,
  toInstructionsModel,
} from "./checkoutView"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// Shared request handling for the four checkout page files (root + language-prefixed). It returns a
// Response for redirects/errors or the props a template renders; the pages stay thin.

export type CheckoutPageContext = VisitorContext & {
  request: { method: string; headers: Headers; formData: () => Promise<FormData> }
  url: URL
  params: Record<string, string | undefined>
  response: { status: number; headers: Headers }
  redirect: (location: string, status?: number) => Response
}

export type CheckoutPageResult =
  | { response: Response }
  | { view: "missing"; lang: string; defaultLang: string }
  | { view: "checkout"; props: CheckoutProps }
  | { view: "return"; props: CheckoutReturnProps }

const MISSING_STATUS = 404
/** Same cap as `shop.checkout.return` input `reservation`. */
const RESERVATION_MAX_LENGTH = 64

function missing(
  Astro: CheckoutPageContext,
  lang: string,
  defaultLang: string,
): CheckoutPageResult {
  Astro.response.status = MISSING_STATUS
  return { view: "missing", lang, defaultLang }
}

function redirectWithCookies(
  visitor: ReturnType<typeof visitorFrom>,
  location: string,
  status: number,
): Response {
  const headers = new Headers({ location, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  return new Response(null, { status, headers })
}

async function handleCheckout(
  Astro: CheckoutPageContext,
  route: CheckoutRoute,
  info: ChannelInfo,
): Promise<CheckoutPageResult> {
  const visitor = visitorFrom(Astro)
  const extraHeaders: Record<string, string> = {}
  const api = createShopApi(route.lang, visitor, extraHeaders)
  const base = {
    lang: route.lang,
    defaultLang: info.defaultLang,
    canonicalPath: route.checkoutPath,
    title: "Checkout",
    description: "Checkout",
    checkoutPath: route.checkoutPath,
    cartPath: route.cartPath,
  }

  if (Astro.request.method === "POST") {
    const context: CheckoutActionContext = {
      checkoutPath: route.checkoutPath,
      cartPath: route.cartPath,
      headers: extraHeaders,
    }
    const formData = await Astro.request.formData()
    const result = await runCheckoutAction(formData, api, context)
    if (result.kind === "redirect" || result.kind === "error") {
      return { response: redirectWithCookies(visitor, result.location, 303) }
    }
    copyResponseCookies(visitor, Astro.response.headers)
    return {
      view: "checkout",
      props: {
        ...base,
        idempotencyKey: "",
        errorMessage: null,
        checkout: null,
        state: result.kind,
        instructions: result.kind === "pending" ? toInstructionsModel(result.instructions) : null,
        orderNumber: result.kind === "placed" ? result.orderNumber : null,
      },
    }
  }

  const data = await api.cart.get()
  copyResponseCookies(visitor, Astro.response.headers)
  if (!data.cart || data.cart.lines.length === 0) {
    return { response: redirectWithCookies(visitor, route.cartPath, 302) }
  }
  return {
    view: "checkout",
    props: {
      ...base,
      idempotencyKey: crypto.randomUUID(),
      errorMessage: checkoutErrorMessage(Astro.url.searchParams.get("error")),
      checkout: toCheckoutModel(data.cart),
      state: "form",
      instructions: null,
      orderNumber: null,
    },
  }
}

async function handleReturn(
  Astro: CheckoutPageContext,
  route: CheckoutRoute,
  info: ChannelInfo,
): Promise<CheckoutPageResult> {
  const reservation = Astro.url.searchParams.get("reservation")?.trim() ?? ""
  const base = {
    lang: route.lang,
    defaultLang: info.defaultLang,
    canonicalPath: route.returnPath,
    title: "Payment return",
    description: "Payment return",
    reservation,
    returnPath: route.returnPath,
    checkoutPath: route.checkoutPath,
    cartPath: route.cartPath,
  }
  if (!reservation) {
    return { view: "return", props: { ...base, status: "not_found", orderNumber: null } }
  }
  // The contract rejects longer ids with INVALID_INPUT; such an id cannot exist, so answer 404 here.
  if (reservation.length > RESERVATION_MAX_LENGTH) {
    Astro.response.status = MISSING_STATUS
    return {
      view: "return",
      props: { ...base, reservation: "", status: "not_found", orderNumber: null },
    }
  }

  const visitor = visitorFrom(Astro)
  const api = createShopApi(route.lang, visitor)
  try {
    const result = await api.checkout.return({ reservation })
    copyResponseCookies(visitor, Astro.response.headers)
    return {
      view: "return",
      props: { ...base, status: result.status, orderNumber: result.order?.number ?? null },
    }
  } catch (error) {
    if (error instanceof RpcError && error.code === "NOT_FOUND") {
      Astro.response.status = MISSING_STATUS
      return { view: "return", props: { ...base, status: "not_found", orderNumber: null } }
    }
    throw error
  }
}

/** Language guard + POST/GET handling for one checkout page (`kind` picks the route suffix). */
export async function handleCheckoutPage(
  Astro: CheckoutPageContext,
  kind: CheckoutKind,
): Promise<CheckoutPageResult> {
  const info = await getChannelInfo()
  Astro.response.headers.set("cache-control", "no-store")
  const resolved = resolveCheckoutRoute(Astro.params.lang, info, kind)
  if (resolved && "redirect" in resolved)
    return { response: Astro.redirect(resolved.redirect, 301) }
  if (!resolved) return missing(Astro, info.defaultLang, info.defaultLang)
  return kind === "return"
    ? handleReturn(Astro, resolved.route, info)
    : handleCheckout(Astro, resolved.route, info)
}

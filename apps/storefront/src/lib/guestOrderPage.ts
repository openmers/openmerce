import { RpcError } from "@openmers/contract/client"
import { type OrderDetailModel, toOrderDetailModel } from "./accountOrders"
import { createShopApi, getChannelInfo, type ShopClient } from "./api"
import { type VisitorContext, visitorFrom } from "./visitor"

// Guest order page (`/order?token=otk_…`), linked from the order mail. The token is a bearer
// secret: the page is never cached or indexed, sends no referrer, and every bad token ends on the
// same plain not-found page that says nothing about why.

/** Public path; the order mail builds the same path on the channel's primary domain. */
export const GUEST_ORDER_PATH = "/order"

export const GUEST_ORDER_HEADERS = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex",
} as const

const PREFIX = "otk_"
// Same bounds as the `shop.orders.guest` input; anything outside them can never match.
const MIN_LENGTH = 5
const MAX_LENGTH = 200

/** The guest token from the query string, or `null` when it cannot be one. */
export function guestOrderToken(url: URL): string | null {
  const token = (url.searchParams.get("token") ?? "").trim()
  if (!token.startsWith(PREFIX) || token.length < MIN_LENGTH || token.length > MAX_LENGTH) {
    return null
  }
  return token
}

type GuestOrder = Awaited<ReturnType<ShopClient["orders"]["guest"]>>["order"]

/** The order the token opens; unknown, revoked or other-channel tokens are `null`. */
export async function loadGuestOrder(
  api: ShopClient,
  token: string | null,
): Promise<GuestOrder | null> {
  if (token === null) return null
  try {
    return (await api.orders.guest({ token })).order
  } catch (error) {
    if (error instanceof RpcError && error.code === "NOT_FOUND") return null
    throw error
  }
}

export type GuestOrderContext = VisitorContext & {
  url: URL
  response: { status: number; headers: Headers }
}

export type GuestOrderProps = OrderDetailModel & {
  lang: string
  defaultLang: string
  title: string
  canonicalPath: string
}

export type GuestOrderResult = { view: "missing" } | { view: "order"; props: GuestOrderProps }

export async function handleGuestOrderPage(Astro: GuestOrderContext): Promise<GuestOrderResult> {
  for (const [name, value] of Object.entries(GUEST_ORDER_HEADERS)) {
    Astro.response.headers.set(name, value)
  }
  const info = await getChannelInfo()
  // Visitor headers keep the API's per-visitor rate limit on token guesses.
  const api = createShopApi(info.defaultLang, visitorFrom(Astro))
  const order = await loadGuestOrder(api, guestOrderToken(Astro.url))
  if (!order) {
    Astro.response.status = 404
    return { view: "missing" }
  }
  return {
    view: "order",
    props: {
      ...toOrderDetailModel(order, info.defaultLang, info.defaultLang),
      lang: info.defaultLang,
      defaultLang: info.defaultLang,
      title: `Order ${order.number}`,
      canonicalPath: GUEST_ORDER_PATH,
    },
  }
}

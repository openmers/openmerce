import type { ShopVisitor } from "./api"

/** The subset of Astro's request context the visitor mapping needs. */
export type VisitorContext = {
  request: { headers: Headers }
  clientAddress?: string
}

/** Maps the incoming storefront request onto the API call's visitor context. */
export function visitorFrom(context: VisitorContext): ShopVisitor {
  const headers = context.request.headers
  return {
    cookie: headers.get("cookie"),
    clientAddress: context.clientAddress ?? null,
    cfConnectingIp: headers.get("cf-connecting-ip"),
    xRealIp: headers.get("x-real-ip"),
    xForwardedFor: headers.get("x-forwarded-for"),
    proto: headers.get("x-forwarded-proto"),
    responseCookies: [],
  }
}

/** Copies every `Set-Cookie` the API returned onto the storefront response (redirects included). */
export function copyResponseCookies(visitor: ShopVisitor, target: Headers): void {
  for (const cookie of visitor.responseCookies ?? []) target.append("set-cookie", cookie)
}

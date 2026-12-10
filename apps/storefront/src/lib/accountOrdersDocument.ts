import { RpcError } from "@openmers/contract/client"
import { ORDER_DOCUMENT_HEADERS } from "./accountOrdersView"
import { accountOrderDocumentPath, accountPath, resolveAccountRoute } from "./accountRoutes"
import { createShopApi, getChannelInfo } from "./api"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// The printable order summary is a raw HTML response, so it lives apart from the rendered pages.

export type AccountOrderDocumentContext = VisitorContext & {
  request: { method: string; headers: Headers }
  url: URL
  params: Record<string, string | undefined>
  response: { status: number; headers: Headers }
}

const NOT_FOUND = 404

function isCode(error: unknown, code: string): boolean {
  return error instanceof RpcError && error.code === code
}

function noStore(status?: number): Response {
  return new Response(null, { status, headers: { "cache-control": "no-store" } })
}

/** Streams the API's HTML with a sandboxing CSP; unknown or foreign ids answer 404. */
export async function handleAccountOrderDocument(
  Astro: AccountOrderDocumentContext,
): Promise<Response> {
  const id = Astro.params.id ?? ""
  const info = await getChannelInfo()
  Astro.response.headers.set("cache-control", "no-store")
  const route = resolveAccountRoute(Astro.params.lang, info)
  if (route === null) return noStore(NOT_FOUND)
  if ("redirect" in route) {
    const target = accountOrderDocumentPath(info.defaultLang, info.defaultLang, id)
    return new Response(null, {
      status: 301,
      headers: { location: `${target}${Astro.url.search}`, "cache-control": "no-store" },
    })
  }

  const visitor = visitorFrom(Astro)
  const api = createShopApi(route.lang, visitor)
  try {
    const document = await api.orders.document({ id })
    return new Response(document.html, { status: 200, headers: ORDER_DOCUMENT_HEADERS })
  } catch (error) {
    if (isCode(error, "UNAUTHENTICATED")) {
      const headers = new Headers({
        location: accountPath(route.lang, info.defaultLang, "signIn"),
        "cache-control": "no-store",
      })
      copyResponseCookies(visitor, headers)
      return new Response(null, { status: 302, headers })
    }
    if (isCode(error, "NOT_FOUND")) return noStore(NOT_FOUND)
    throw error
  }
}

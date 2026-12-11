import { RpcError } from "@openmers/contract/client"
import {
  toOrderDetailModel,
  toOrderListModel,
  toReturnListModel,
  toReturnSettingsModel,
  validCursor,
} from "./accountOrders"
import type { AccountOrderDetailProps, AccountOrdersResult } from "./accountOrdersView"
import {
  accountOrderPath,
  accountOrdersPath,
  accountPath,
  resolveAccountRoute,
} from "./accountRoutes"
import { createShopApi, getChannelInfo } from "./api"
import * as downloads from "./orderDownloads"
import {
  parseReturnForm,
  returnErrorCode,
  returnErrorMessage,
  returnStatusMessage,
} from "./returnForm"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// Request handling for the list/detail/document order pages (root + language-prefixed). Templates
// only print a prebuilt model; every money and date string is resolved here.

export type AccountOrdersContext = VisitorContext & {
  request: { method: string; headers: Headers; formData: () => Promise<FormData> }
  url: URL
  params: Record<string, string | undefined>
  response: { status: number; headers: Headers }
}

const MISSING_STATUS = 404
const NOT_FOUND = "NOT_FOUND"
const UNAUTHENTICATED = "UNAUTHENTICATED"

function isCode(error: unknown, code: string): boolean {
  return error instanceof RpcError && error.code === code
}

function missing(
  Astro: AccountOrdersContext,
  lang: string,
  defaultLang: string,
): AccountOrdersResult {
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

type Resolved =
  | { info: Awaited<ReturnType<typeof getChannelInfo>>; lang: string; defaultLang: string }
  | { response: Response }
  | AccountOrdersResult

/** Language guard shared by the three pages; a default-language prefix redirects, unknown 404s. */
async function resolve(
  Astro: AccountOrdersContext,
  target: (defaultLang: string) => string,
): Promise<Resolved> {
  const info = await getChannelInfo()
  Astro.response.headers.set("cache-control", "no-store")
  Astro.response.headers.set("x-robots-tag", "noindex")
  const route = resolveAccountRoute(Astro.params.lang, info)
  if (route === null) {
    Astro.response.status = MISSING_STATUS
    return { view: "missing", lang: info.defaultLang, defaultLang: info.defaultLang }
  }
  if ("redirect" in route) {
    const status = Astro.request.method === "GET" ? 301 : 308
    const location = `${target(info.defaultLang)}${Astro.url.search}`
    return {
      response: new Response(null, { status, headers: { location, "cache-control": "no-store" } }),
    }
  }
  return { info, lang: route.lang, defaultLang: info.defaultLang }
}

function signInFor(lang: string, defaultLang: string): string {
  return accountPath(lang, defaultLang, "signIn")
}

/** `/account/orders` list with a validated cursor. */
export async function handleAccountOrders(
  Astro: AccountOrdersContext,
): Promise<AccountOrdersResult> {
  const resolved = await resolve(Astro, (defaultLang) =>
    accountOrdersPath(defaultLang, defaultLang),
  )
  if ("response" in resolved) return resolved
  if ("view" in resolved) return resolved

  const { lang, defaultLang } = resolved
  const visitor = visitorFrom(Astro)
  const api = createShopApi(lang, visitor)
  const cursor = validCursor(Astro.url.searchParams.get("cursor"))
  try {
    const page = await api.orders.list(cursor ? { cursor } : {})
    copyResponseCookies(visitor, Astro.response.headers)
    return {
      view: "orders",
      props: {
        lang,
        defaultLang,
        canonicalPath: accountOrdersPath(lang, defaultLang),
        title: "Your orders",
        description: "Your orders",
        ordersPath: accountOrdersPath(lang, defaultLang),
        accountPath: accountPath(lang, defaultLang),
        signInPath: signInFor(lang, defaultLang),
        orders: toOrderListModel(page, lang, defaultLang),
      },
    }
  } catch (error) {
    if (isCode(error, UNAUTHENTICATED)) {
      return { response: redirectWithCookies(visitor, signInFor(lang, defaultLang), 302) }
    }
    throw error
  }
}

async function submitReturn(
  Astro: AccountOrdersContext,
  api: ReturnType<typeof createShopApi>,
  extraHeaders: Record<string, string>,
  visitor: ReturnType<typeof visitorFrom>,
  actionPath: string,
  lang: string,
  defaultLang: string,
  lines: { id: string; quantity: number }[],
  formData: FormData,
): Promise<AccountOrdersResult> {
  const parsed = parseReturnForm(formData, lines)
  if (!parsed.ok) {
    return { response: redirectWithCookies(visitor, `${actionPath}?error=${parsed.error}`, 303) }
  }
  extraHeaders["Idempotency-Key"] =
    (formData.get("idempotencyKey") as string | null)?.trim() || crypto.randomUUID()
  try {
    await api.returns.request({
      orderId: Astro.params.id ?? "",
      lines: parsed.lines,
      kind: parsed.kind,
      ...(parsed.reason ? { reason: parsed.reason } : {}),
    })
    return {
      response: redirectWithCookies(visitor, `${actionPath}?status=return_requested`, 303),
    }
  } catch (error) {
    if (isCode(error, UNAUTHENTICATED)) {
      return { response: redirectWithCookies(visitor, signInFor(lang, defaultLang), 302) }
    }
    const code = error instanceof RpcError ? returnErrorCode(error.code) : "request_failed"
    return { response: redirectWithCookies(visitor, `${actionPath}?error=${code}`, 303) }
  }
}

/** Order detail; POST opens a return on the same page. */
export async function handleAccountOrder(
  Astro: AccountOrdersContext,
): Promise<AccountOrdersResult> {
  const id = Astro.params.id ?? ""
  const resolved = await resolve(Astro, (defaultLang) =>
    accountOrderPath(defaultLang, defaultLang, id),
  )
  if ("response" in resolved) return resolved
  if ("view" in resolved) return resolved

  const { lang, defaultLang } = resolved
  const visitor = visitorFrom(Astro)
  const extraHeaders: Record<string, string> = {}
  const api = createShopApi(lang, visitor, extraHeaders)
  const actionPath = accountOrderPath(lang, defaultLang, id)
  try {
    const { order } = await api.orders.get({ id })
    const lines = order.lines.map((line) => ({ id: line.id, quantity: line.quantity }))
    if (Astro.request.method === "POST") {
      const formData = await Astro.request.formData()
      const downloadId = downloads.postedDownloadId(formData)
      if (downloadId !== null) {
        // The API claims only the signed-in customer's own entitlements; others are refused.
        const claimed = await downloads.claimDownload(api, downloadId)
        if ("error" in claimed) {
          const location = `${actionPath}?error=${claimed.error}`
          return { response: redirectWithCookies(visitor, location, 303) }
        }
        const response = downloads.downloadRedirect(claimed.url)
        copyResponseCookies(visitor, response.headers)
        return { response }
      }
      return await submitReturn(
        Astro,
        api,
        extraHeaders,
        visitor,
        actionPath,
        lang,
        defaultLang,
        lines,
        formData,
      )
    }
    const [settings, list, owned] = await Promise.all([
      api.returns.settings(),
      api.returns.list({ orderId: id }),
      api.downloads.list({ orderId: id }),
    ])
    copyResponseCookies(visitor, Astro.response.headers)
    const props: AccountOrderDetailProps = {
      ...toOrderDetailModel(order, lang, defaultLang),
      lang,
      defaultLang,
      canonicalPath: actionPath,
      title: `Order ${order.number}`,
      description: `Order ${order.number}`,
      ordersPath: accountOrdersPath(lang, defaultLang),
      accountPath: accountPath(lang, defaultLang),
      signInPath: signInFor(lang, defaultLang),
      returnSettings: toReturnSettingsModel(settings),
      returns: toReturnListModel(list.items, lang),
      returnActionPath: actionPath,
      downloads: downloads.toDownloadModels(owned.items, lang, Date.now()),
      idempotencyKey: crypto.randomUUID(),
      statusMessage: returnStatusMessage(Astro.url.searchParams.get("status")),
      errorMessage:
        downloads.downloadErrorMessage(Astro.url.searchParams.get("error")) ??
        returnErrorMessage(Astro.url.searchParams.get("error")),
    }
    return { view: "order", props }
  } catch (error) {
    if (isCode(error, UNAUTHENTICATED)) {
      return { response: redirectWithCookies(visitor, signInFor(lang, defaultLang), 302) }
    }
    if (isCode(error, NOT_FOUND)) return missing(Astro, lang, defaultLang)
    throw error
  }
}

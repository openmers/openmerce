import { RpcError } from "@openmers/contract/client"
import {
  ACCOUNT_ERROR,
  runCancelDeletion,
  runForgot,
  runRemoveFavourite,
  runRequestDeletion,
  runResendVerification,
  runReset,
  runSignIn,
  runSignOut,
  runSignUp,
  runVerify,
} from "./account"
import {
  type AccountKind,
  accountAddressesPath,
  accountOrdersPath,
  accountPath,
  resolveAccountRoute,
} from "./accountRoutes"
import {
  type AccountProps,
  accountErrorMessage,
  accountStatusMessage,
  accountTitle,
  formatDeletionDate,
  toCustomerModel,
} from "./accountView"
import { createShopApi, getChannelInfo } from "./api"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"
import { loadFavourites } from "./wishlist"

// Shared request handling for the twelve account page files (root + language-prefixed). It returns a
// Response for redirects/errors or the props the template renders; the pages stay thin.

export type AccountPageContext = VisitorContext & {
  request: { method: string; headers: Headers; formData: () => Promise<FormData> }
  url: URL
  params: Record<string, string | undefined>
  response: { status: number; headers: Headers }
  redirect: (location: string, status?: number) => Response
}

export type AccountPageResult =
  | { response: Response }
  | { view: "missing"; lang: string; defaultLang: string }
  | { view: "account"; props: AccountProps }

const MISSING_STATUS = 404
const TOKEN_PAGES = new Set<AccountKind>(["reset", "verify"])

function redirectWithCookies(
  visitor: ReturnType<typeof visitorFrom>,
  location: string,
  status: number,
  kind: AccountKind,
): Response {
  const headers = new Headers({ location, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  // Any redirect away from a token page keeps the token out of the referer chain.
  if (TOKEN_PAGES.has(kind)) headers.set("referrer-policy", "same-origin")
  return new Response(null, { status, headers })
}

/** The signed-in customer's own data as a JSON download; a failure goes back to the overview. */
export async function exportDataResponse(
  api: ReturnType<typeof createShopApi>,
  visitor: ReturnType<typeof visitorFrom>,
  context: { lang: string; defaultLang: string },
): Promise<Response> {
  try {
    const data = await api.account.exportData()
    const headers = new Headers({
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="my-data.json"',
      "cache-control": "no-store",
    })
    copyResponseCookies(visitor, headers)
    return new Response(JSON.stringify(data, null, 2), { status: 200, headers })
  } catch {
    const overview = accountPath(context.lang, context.defaultLang, "overview")
    return redirectWithCookies(
      visitor,
      `${overview}?error=${ACCOUNT_ERROR.requestFailed}`,
      303,
      "overview",
    )
  }
}

function paths(lang: string, defaultLang: string) {
  return {
    accountPath: accountPath(lang, defaultLang, "overview"),
    ordersPath: accountOrdersPath(lang, defaultLang),
    addressesPath: accountAddressesPath(lang, defaultLang),
    signInPath: accountPath(lang, defaultLang, "signIn"),
    signUpPath: accountPath(lang, defaultLang, "signUp"),
    forgotPath: accountPath(lang, defaultLang, "forgot"),
    resetPath: accountPath(lang, defaultLang, "reset"),
    verifyPath: accountPath(lang, defaultLang, "verify"),
  }
}

async function dispatch(
  kind: AccountKind,
  formData: FormData,
  api: ReturnType<typeof createShopApi>,
  context: { lang: string; defaultLang: string },
): Promise<string> {
  switch (kind) {
    case "signIn":
      return runSignIn(formData, api, context)
    case "signUp":
      return runSignUp(formData, api, context)
    case "forgot":
      return runForgot(formData, api, context)
    case "reset":
      return runReset(formData, api, context)
    case "verify":
      if (formData.get("action") === "resendVerification") {
        return runResendVerification(formData, api, context)
      }
      return runVerify(formData, api, context)
    case "overview": {
      const action = formData.get("action")
      if (action === "requestDeletion") return runRequestDeletion(api, context)
      if (action === "cancelDeletion") return runCancelDeletion(api, context)
      if (action === "removeFavourite") return runRemoveFavourite(formData, api, context)
      return runSignOut(api, context)
    }
    default:
      return runSignOut(api, context)
  }
}

/** Language guard + GET/POST handling for one account page (`kind` picks the route suffix). */
export async function handleAccountPage(
  Astro: AccountPageContext,
  kind: AccountKind,
): Promise<AccountPageResult> {
  const info = await getChannelInfo()
  Astro.response.headers.set("cache-control", "no-store")
  // `same-origin`, not `no-referrer`: with no-referrer Chrome posts forms with `Origin: null`, which the origin check rejects.
  if (TOKEN_PAGES.has(kind)) Astro.response.headers.set("referrer-policy", "same-origin")

  const resolved = resolveAccountRoute(Astro.params.lang, info)
  if (resolved === null) {
    Astro.response.status = MISSING_STATUS
    return { view: "missing", lang: info.defaultLang, defaultLang: info.defaultLang }
  }
  if ("redirect" in resolved) {
    const target = accountPath(info.defaultLang, info.defaultLang, kind)
    const status = Astro.request.method === "GET" ? 301 : 308
    const headers = new Headers({
      location: `${target}${Astro.url.search}`,
      "cache-control": "no-store",
    })
    // The prefix redirect keeps the query string, so a token must not leak through the referer.
    if (TOKEN_PAGES.has(kind)) headers.set("referrer-policy", "same-origin")
    return { response: new Response(null, { status, headers }) }
  }

  const lang = resolved.lang
  const defaultLang = info.defaultLang
  const visitor = visitorFrom(Astro)
  const api = createShopApi(lang, visitor)
  const context = { lang, defaultLang }
  const token =
    kind === "reset" || kind === "verify" ? (Astro.url.searchParams.get("token")?.trim() ?? "") : ""

  if (Astro.request.method === "POST") {
    const formData = await Astro.request.formData()
    // A reset/verify form may hide the token; fall back to the query string when it is missing.
    if (TOKEN_PAGES.has(kind) && !formData.get("token") && token) formData.set("token", token)
    if (kind === "overview" && formData.get("action") === "exportData") {
      return { response: await exportDataResponse(api, visitor, context) }
    }
    const location = await dispatch(kind, formData, api, context)
    return { response: redirectWithCookies(visitor, location, 303, kind) }
  }

  const base = {
    lang,
    defaultLang,
    canonicalPath: accountPath(lang, defaultLang, kind),
    title: accountTitle(kind),
    description: accountTitle(kind),
    kind,
    ...paths(lang, defaultLang),
    statusMessage: accountStatusMessage(Astro.url.searchParams.get("status")),
    errorMessage:
      accountErrorMessage(Astro.url.searchParams.get("error")) ??
      (TOKEN_PAGES.has(kind) && !token ? accountErrorMessage("missing_token") : null),
    token,
    customer: null,
    favourites: null,
    deletionRequestedAt: null,
  }

  if (kind !== "overview") return { view: "account", props: base }

  try {
    const data = await api.account.me()
    const favourites = await loadFavourites(api)
    copyResponseCookies(visitor, Astro.response.headers)
    return {
      view: "account",
      props: {
        ...base,
        customer: toCustomerModel(data.customer),
        favourites,
        deletionRequestedAt:
          data.deletionRequestedAt === null
            ? null
            : formatDeletionDate(data.deletionRequestedAt, lang),
      },
    }
  } catch (error) {
    if (error instanceof RpcError && error.code === "UNAUTHENTICATED") {
      return { response: redirectWithCookies(visitor, base.signInPath, 302, kind) }
    }
    throw error
  }
}

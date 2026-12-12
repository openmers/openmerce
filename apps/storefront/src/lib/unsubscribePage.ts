import { createShopApi, getChannelInfo, type ShopClient } from "./api"

// One-click unsubscribe page (`/unsubscribe?token=...`). The page is JS-free: a GET shows one
// button, its POST calls the public shop route, and every outcome renders the same confirmation so
// the page never reveals whether an account exists or a token is valid.

/** Token from the query string; trimmed, empty when absent. */
export function unsubscribeToken(url: URL): string {
  return (url.searchParams.get("token") ?? "").trim()
}

/** Token carried by the form, falling back to the query string when the field is missing. */
export function unsubscribeTokenFromForm(formData: FormData, url: URL): string {
  const value = formData.get("token")
  if (typeof value === "string" && value.trim().length > 0) return value.trim()
  return unsubscribeToken(url)
}

/**
 * Posts the token to the public shop route. Failures are swallowed: a missing token, an invalid
 * token and an unknown address all end on the same neutral confirmation.
 */
export async function runUnsubscribe(api: ShopClient, token: string): Promise<void> {
  const value = token.trim()
  if (value.length === 0) return
  try {
    await api.account.consent.unsubscribe({ token: value })
  } catch {
    // Neutral by design; the page must not disclose whether the address exists.
  }
}

/** Body a mailbox provider sends for `List-Unsubscribe-Post: List-Unsubscribe=One-Click`. */
export function isOneClick(formData: FormData): boolean {
  return formData.get("List-Unsubscribe") === "One-Click"
}

/** Public path the storefront serves and the mail link points at. */
const PATH = "/unsubscribe"

export type UnsubscribePageContext = {
  request: { method: string; formData: () => Promise<FormData> }
  url: URL
  response: { status: number; headers: Headers }
}

export type UnsubscribeProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  token: string
  done: boolean
}

export type UnsubscribePageResult =
  | { response: Response }
  | { view: "unsubscribe"; props: UnsubscribeProps }

/**
 * GET shows the single-button form; POST applies the token and redirects to the same neutral
 * confirmation whatever the outcome. The token stays out of the final URL and the referer chain.
 */
export async function handleUnsubscribePage(
  Astro: UnsubscribePageContext,
): Promise<UnsubscribePageResult> {
  const info = await getChannelInfo()
  Astro.response.headers.set("cache-control", "no-store")
  Astro.response.headers.set("referrer-policy", "same-origin")

  if (Astro.request.method === "POST") {
    const formData = await Astro.request.formData()
    const token = unsubscribeTokenFromForm(formData, Astro.url)
    await runUnsubscribe(createShopApi(info.defaultLang), token)
    // RFC 8058 one-click POST from a mailbox provider: answer 200, no redirect to follow.
    if (isOneClick(formData)) {
      return {
        response: new Response(null, { status: 200, headers: { "cache-control": "no-store" } }),
      }
    }
    return {
      response: new Response(null, {
        status: 303,
        headers: {
          location: `${PATH}?status=done`,
          "cache-control": "no-store",
          "referrer-policy": "same-origin",
        },
      }),
    }
  }

  return {
    view: "unsubscribe",
    props: {
      lang: info.defaultLang,
      defaultLang: info.defaultLang,
      canonicalPath: PATH,
      title: "Unsubscribe",
      description: "Unsubscribe from marketing e-mail.",
      token: unsubscribeToken(Astro.url),
      done: Astro.url.searchParams.get("status") === "done",
    },
  }
}

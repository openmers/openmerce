import type { ChannelInfo } from "./api"

// Account URLs. The word `account` is never localized; only the language prefix moves, so every
// route has a prefix-less and a `/{lang}/account/...` variant.

export type AccountKind = "overview" | "signIn" | "signUp" | "forgot" | "reset" | "verify"

const SUFFIX: Record<AccountKind, string> = {
  overview: "",
  signIn: "/sign-in",
  signUp: "/sign-up",
  forgot: "/forgot",
  reset: "/reset",
  verify: "/verify",
}

function prefix(lang: string, defaultLang: string): string {
  return lang.toLowerCase() === defaultLang.toLowerCase() ? "" : `/${lang}`
}

/** `/account` for the default language, `/{lang}/account` otherwise, plus the kind suffix. */
export function accountPath(
  lang: string,
  defaultLang: string,
  kind: AccountKind = "overview",
): string {
  return `${prefix(lang, defaultLang)}/account${SUFFIX[kind]}`
}

/** `/account/orders` for the default language, `/{lang}/account/orders` otherwise. */
export function accountOrdersPath(lang: string, defaultLang: string): string {
  return `${prefix(lang, defaultLang)}/account/orders`
}

/** One order's detail page; the id is encoded but never parsed here. */
export function accountOrderPath(lang: string, defaultLang: string, id: string): string {
  return `${accountOrdersPath(lang, defaultLang)}/${encodeURIComponent(id)}`
}

/** Printable order summary; rendered by the API as HTML. */
export function accountOrderDocumentPath(lang: string, defaultLang: string, id: string): string {
  return `${accountOrderPath(lang, defaultLang, id)}/document`
}

/** `/account/addresses` for the default language, `/{lang}/account/addresses` otherwise. */
export function accountAddressesPath(lang: string, defaultLang: string): string {
  return `${prefix(lang, defaultLang)}/account/addresses`
}

/** One address's edit page; the id is encoded but never parsed here. */
export function accountAddressPath(lang: string, defaultLang: string, id: string): string {
  return `${accountAddressesPath(lang, defaultLang)}/${encodeURIComponent(id)}`
}

export type AccountRouteResult = { lang: string } | { redirect: true } | null

/**
 * Resolve the language for an account page. An unknown prefix is `null` (404); the default
 * language's prefix redirects to the prefix-less URL; otherwise the channel's casing is kept.
 */
export function resolveAccountRoute(
  langParam: string | undefined,
  info: ChannelInfo,
): AccountRouteResult {
  if (langParam === undefined) return { lang: info.defaultLang }
  const wanted = langParam.toLowerCase()
  const match = info.langs.find((candidate) => candidate.toLowerCase() === wanted)
  if (!match) return null
  if (match.toLowerCase() === info.defaultLang.toLowerCase()) return { redirect: true }
  return { lang: match }
}

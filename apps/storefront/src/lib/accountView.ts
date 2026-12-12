import type { AccountKind } from "./accountRoutes"
import { ownValue } from "./ownValue"
import type { FavouriteModel } from "./wishlist"

// Presentation model for the account pages. Templates only print strings; unknown query codes map to
// `null` so no attacker-controlled text is ever echoed.

export type AccountCustomerModel = {
  displayName: string
  email: string
}

export type AccountProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  kind: AccountKind
  accountPath: string
  ordersPath: string
  addressesPath: string
  signInPath: string
  signUpPath: string
  forgotPath: string
  resetPath: string
  verifyPath: string
  statusMessage: string | null
  errorMessage: string | null
  /** Only rendered on the reset and verify pages (a hidden form field). */
  token: string
  customer: AccountCustomerModel | null
  /** Saved favourites; `null` when the app is off, so the section is hidden. */
  favourites: FavouriteModel[] | null
  /** Formatted pending erasure date, or `null` when no request is pending. */
  deletionRequestedAt: string | null
}

const TITLES: Record<AccountKind, string> = {
  overview: "Your account",
  signIn: "Sign in",
  signUp: "Create account",
  forgot: "Reset password",
  reset: "Choose a new password",
  verify: "Verify your email",
}

export function accountTitle(kind: AccountKind): string {
  return TITLES[kind]
}

const STATUS_MESSAGES: Record<string, string> = {
  check_email: "Check your email for the next step.",
  signed_out: "You have been signed out.",
  password_reset: "Your password was reset. Please sign in.",
  email_verified: "Your email is verified. Please sign in.",
  deletion_requested: "Your account is scheduled for deletion.",
  deletion_cancelled: "Account deletion cancelled.",
  favourite_removed: "Favourite removed.",
}

const ERROR_MESSAGES: Record<string, string> = {
  sign_in_failed: "Incorrect email or password.",
  invalid_email: "Enter a valid email address.",
  invalid_password: "Use at least 8 characters for the password.",
  reset_failed: "This reset link is invalid or has expired.",
  verify_failed: "This verification link is invalid or has expired.",
  missing_token: "This link is missing its token.",
  request_failed: "Something went wrong. Please try again in a moment.",
}

export function accountStatusMessage(code: string | null): string | null {
  if (!code) return null
  return ownValue(STATUS_MESSAGES, code) ?? null
}

export function accountErrorMessage(code: string | null): string | null {
  if (!code) return null
  return ownValue(ERROR_MESSAGES, code) ?? null
}

/** Dates render in the page language, always in UTC (server-side rendering has no visitor zone). */
export function formatDeletionDate(ms: number, lang: string): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" }
  try {
    return new Intl.DateTimeFormat(lang, options).format(ms)
  } catch {
    return new Intl.DateTimeFormat("en-US", options).format(ms)
  }
}

/** Profile from `shop.account.me` → the overview model; the name falls back to the e-mail. */
export function toCustomerModel(profile: {
  email: string
  firstName: string | null
  lastName: string | null
}): AccountCustomerModel {
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim()
  return { displayName: name || profile.email, email: profile.email }
}

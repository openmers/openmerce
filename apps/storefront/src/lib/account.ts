import { type AccountKind, accountPath } from "./accountRoutes"
import type { ShopClient } from "./api"

// JS-free account mutations. Every function is pure orchestration over FormData and the shop client,
// so each action is unit-tested without Astro. All routes redirect with known `?status=`/`?error=`
// codes only: input is never echoed and no e-mail or password ever lands in a URL.

export const MIN_PASSWORD = 8

export type AccountActionContext = { lang: string; defaultLang: string }

export const ACCOUNT_STATUS = {
  checkEmail: "check_email",
  signedOut: "signed_out",
  passwordReset: "password_reset",
  emailVerified: "email_verified",
  deletionRequested: "deletion_requested",
  deletionCancelled: "deletion_cancelled",
  favouriteRemoved: "favourite_removed",
} as const

export const ACCOUNT_ERROR = {
  signInFailed: "sign_in_failed",
  invalidEmail: "invalid_email",
  invalidPassword: "invalid_password",
  resetFailed: "reset_failed",
  verifyFailed: "verify_failed",
  missingToken: "missing_token",
  requestFailed: "request_failed",
} as const

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

/** Passwords are used verbatim: a leading or trailing space is part of the secret. */
function raw(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value : ""
}

function email(formData: FormData): string {
  return field(formData, "email").toLowerCase()
}

function path(context: AccountActionContext, kind: AccountKind): string {
  return accountPath(context.lang, context.defaultLang, kind)
}

function withStatus(location: string, code: string): string {
  return `${location}?status=${code}`
}

function withError(location: string, code: string): string {
  return `${location}?error=${code}`
}

/**
 * Sign-up answers with the same `check_email` result for a new and an existing address (the API is
 * already generic); local validation errors are shown before any request.
 */
export async function runSignUp(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "signUp")
  const address = email(formData)
  const password = raw(formData, "password")
  if (!address) return withError(page, ACCOUNT_ERROR.invalidEmail)
  if (password.length < MIN_PASSWORD) return withError(page, ACCOUNT_ERROR.invalidPassword)
  const name = field(formData, "name")
  try {
    await api.account.auth.signUp({ email: address, password, ...(name ? { name } : {}) })
  } catch {
    // The API answers an existing address with `ok`, so an error here says nothing about the account.
    return withError(page, ACCOUNT_ERROR.requestFailed)
  }
  return withStatus(page, ACCOUNT_STATUS.checkEmail)
}

/** Success goes straight to the account overview; every failure is one generic message. */
export async function runSignIn(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const address = email(formData)
  const password = raw(formData, "password")
  if (!address || !password) return withError(path(context, "signIn"), ACCOUNT_ERROR.signInFailed)
  try {
    await api.account.auth.signIn({ email: address, password })
    return path(context, "overview")
  } catch {
    return withError(path(context, "signIn"), ACCOUNT_ERROR.signInFailed)
  }
}

/** Signs out (the API clears the cookie) and returns to sign-in; a failed call still redirects. */
export async function runSignOut(api: ShopClient, context: AccountActionContext): Promise<string> {
  try {
    await api.account.auth.signOut()
  } catch {
    // The redirect clears the page state either way; the API is idempotent.
  }
  return withStatus(path(context, "signIn"), ACCOUNT_STATUS.signedOut)
}

/** Always answers `check_email`, also for an unknown address (no account enumeration). */
export async function runForgot(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "forgot")
  const address = email(formData)
  if (!address) return withError(page, ACCOUNT_ERROR.invalidEmail)
  try {
    await api.account.auth.requestPasswordReset({ email: address })
  } catch {
    return withError(page, ACCOUNT_ERROR.requestFailed)
  }
  return withStatus(page, ACCOUNT_STATUS.checkEmail)
}

/** Same `check_email` answer whether or not an unverified account exists (the API never tells). */
export async function runResendVerification(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const address = email(formData)
  if (!address) return withError(path(context, "verify"), ACCOUNT_ERROR.invalidEmail)
  try {
    await api.account.auth.resendVerification({ email: address })
  } catch {
    return withError(path(context, "verify"), ACCOUNT_ERROR.requestFailed)
  }
  return withStatus(path(context, "signIn"), ACCOUNT_STATUS.checkEmail)
}

/** Sets the new password from the mail token; the token may stay in the URL for a retry. */
export async function runReset(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "reset")
  const token = field(formData, "token")
  const password = raw(formData, "password")
  if (!token) return withError(page, ACCOUNT_ERROR.missingToken)
  if (password.length < MIN_PASSWORD) {
    return `${withError(page, ACCOUNT_ERROR.invalidPassword)}&token=${encodeURIComponent(token)}`
  }
  try {
    await api.account.auth.confirmPasswordReset({ token, password })
    return withStatus(path(context, "signIn"), ACCOUNT_STATUS.passwordReset)
  } catch {
    return `${withError(page, ACCOUNT_ERROR.resetFailed)}&token=${encodeURIComponent(token)}`
  }
}

/** Requests erasure after the 10-day wait; repeating it keeps the first request date. */
export async function runRequestDeletion(
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "overview")
  try {
    await api.account.requestDeletion()
  } catch {
    return withError(page, ACCOUNT_ERROR.requestFailed)
  }
  return withStatus(page, ACCOUNT_STATUS.deletionRequested)
}

/** Withdraws a pending erasure request; the API also accepts a cancel with none pending. */
export async function runCancelDeletion(
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "overview")
  try {
    await api.account.cancelDeletion()
  } catch {
    return withError(page, ACCOUNT_ERROR.requestFailed)
  }
  return withStatus(page, ACCOUNT_STATUS.deletionCancelled)
}

/** Removes one saved favourite from the overview list. */
export async function runRemoveFavourite(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "overview")
  const productId = field(formData, "productId")
  if (!productId) return withError(page, ACCOUNT_ERROR.requestFailed)
  const variantId = field(formData, "variantId")
  try {
    await api.wishlist.remove({ productId, ...(variantId ? { variantId } : {}) })
  } catch {
    return withError(page, ACCOUNT_ERROR.requestFailed)
  }
  return withStatus(page, ACCOUNT_STATUS.favouriteRemoved)
}

/** Confirms the e-mail from the mail token (GET only renders the button; POST calls this). */
export async function runVerify(
  formData: FormData,
  api: ShopClient,
  context: AccountActionContext,
): Promise<string> {
  const page = path(context, "verify")
  const token = field(formData, "token")
  if (!token) return withError(page, ACCOUNT_ERROR.missingToken)
  try {
    await api.account.auth.verifyEmail({ token })
    return withStatus(path(context, "signIn"), ACCOUNT_STATUS.emailVerified)
  } catch {
    return `${withError(page, ACCOUNT_ERROR.verifyFailed)}&token=${encodeURIComponent(token)}`
  }
}

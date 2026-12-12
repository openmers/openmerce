import { describe, expect, it, vi } from "vitest"
import {
  ACCOUNT_ERROR,
  ACCOUNT_STATUS,
  runCancelDeletion,
  runForgot,
  runRequestDeletion,
  runResendVerification,
  runReset,
  runSignIn,
  runSignOut,
  runSignUp,
  runVerify,
} from "./account"
import { accountPath, resolveAccountRoute } from "./accountRoutes"
import { accountErrorMessage, accountStatusMessage, formatDeletionDate } from "./accountView"
import type { ShopClient } from "./api"

const EN = { lang: "en", defaultLang: "en" }
const INFO = { code: "default", defaultLang: "en", langs: ["en", "tr"] }

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function fakeClient() {
  const auth = {
    signUp: vi.fn().mockResolvedValue({ ok: true }),
    signIn: vi.fn().mockResolvedValue({ ok: true }),
    signOut: vi.fn().mockResolvedValue({ ok: true }),
    requestPasswordReset: vi.fn().mockResolvedValue({ ok: true }),
    confirmPasswordReset: vi.fn().mockResolvedValue({ ok: true }),
    verifyEmail: vi.fn().mockResolvedValue({ ok: true }),
    resendVerification: vi.fn().mockResolvedValue({ ok: true }),
  }
  const account = {
    auth,
    requestDeletion: vi.fn().mockResolvedValue({ ok: true }),
    cancelDeletion: vi.fn().mockResolvedValue({ ok: true }),
  }
  return { client: { account } as unknown as ShopClient, auth, account }
}

describe("account routes", () => {
  it("prefixes non-default languages and keeps the default prefix-less", () => {
    expect(accountPath("en", "en")).toBe("/account")
    expect(accountPath("tr", "en", "signIn")).toBe("/tr/account/sign-in")
    expect(accountPath("tr", "en", "reset")).toBe("/tr/account/reset")
  })

  it("resolves the language, redirecting the default prefix and 404ing an unknown one", () => {
    expect(resolveAccountRoute(undefined, INFO)).toEqual({ lang: "en" })
    expect(resolveAccountRoute("TR", INFO)).toEqual({ lang: "tr" })
    expect(resolveAccountRoute("en", INFO)).toEqual({ redirect: true })
    expect(resolveAccountRoute("xx", INFO)).toBeNull()
  })
})

describe("formatDeletionDate", () => {
  it("formats the request clock in the page language and UTC", () => {
    const ms = Date.UTC(2026, 0, 15, 12, 0, 0)
    expect(formatDeletionDate(ms, "en")).toBe("Jan 15, 2026")
    expect(formatDeletionDate(ms, "tr")).toContain("2026")
  })
})

describe("runSignUp", () => {
  it("sends the optional name and always answers check_email", async () => {
    const { client, auth } = fakeClient()
    const location = await runSignUp(
      form({ name: " Ada ", email: "A@Example.com", password: "correct-password-1" }),
      client,
      EN,
    )
    expect(location).toBe(`/account/sign-up?status=${ACCOUNT_STATUS.checkEmail}`)
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "a@example.com",
      password: "correct-password-1",
      name: "Ada",
    })
  })

  it("reports a failed request instead of claiming a mail was sent", async () => {
    const { client, auth } = fakeClient()
    auth.signUp.mockRejectedValue(new Error("exists"))
    expect(
      await runSignUp(form({ email: "a@example.com", password: "correct-password-1" }), client, EN),
    ).toBe("/account/sign-up?error=request_failed")
  })

  it("rejects a bad email or short password before calling the API", async () => {
    const { client, auth } = fakeClient()
    expect(await runSignUp(form({ email: "", password: "correct-password-1" }), client, EN)).toBe(
      `/account/sign-up?error=${ACCOUNT_ERROR.invalidEmail}`,
    )
    expect(await runSignUp(form({ email: "a@example.com", password: "short" }), client, EN)).toBe(
      `/account/sign-up?error=${ACCOUNT_ERROR.invalidPassword}`,
    )
    expect(auth.signUp).not.toHaveBeenCalled()
  })
})

describe("runSignIn", () => {
  it("goes to the account overview on success without a next parameter", async () => {
    const { client, auth } = fakeClient()
    expect(await runSignIn(form({ email: "a@example.com", password: "secret" }), client, EN)).toBe(
      "/account",
    )
    // Passwords are passed verbatim, not trimmed.
    expect(auth.signIn).toHaveBeenCalledWith({ email: "a@example.com", password: "secret" })
  })

  it("returns one generic failure for a wrong login or empty fields", async () => {
    const { client, auth } = fakeClient()
    auth.signIn.mockRejectedValue(new Error("401"))
    expect(await runSignIn(form({ email: "a@example.com", password: "bad" }), client, EN)).toBe(
      `/account/sign-in?error=${ACCOUNT_ERROR.signInFailed}`,
    )
    expect(await runSignIn(form({ email: "", password: "" }), client, EN)).toBe(
      `/account/sign-in?error=${ACCOUNT_ERROR.signInFailed}`,
    )
  })
})

describe("runSignOut", () => {
  it("calls signOut and returns to sign-in with a known status", async () => {
    const { client, auth } = fakeClient()
    expect(await runSignOut(client, EN)).toBe(`/account/sign-in?status=${ACCOUNT_STATUS.signedOut}`)
    expect(auth.signOut).toHaveBeenCalled()
  })
})

describe("runResendVerification", () => {
  it("answers check_email on sign-in, and reports bad input or a failed request", async () => {
    const { client, auth } = fakeClient()
    expect(await runResendVerification(form({ email: "A@Example.com" }), client, EN)).toBe(
      `/account/sign-in?status=${ACCOUNT_STATUS.checkEmail}`,
    )
    expect(auth.resendVerification).toHaveBeenCalledWith({ email: "a@example.com" })
    expect(await runResendVerification(form({}), client, EN)).toBe(
      `/account/verify?error=${ACCOUNT_ERROR.invalidEmail}`,
    )
    auth.resendVerification.mockRejectedValue(new Error("boom"))
    expect(await runResendVerification(form({ email: "a@example.com" }), client, EN)).toBe(
      `/account/verify?error=${ACCOUNT_ERROR.requestFailed}`,
    )
  })
})

describe("runForgot", () => {
  it("answers check_email, and reports a failed request", async () => {
    const { client, auth } = fakeClient()
    expect(await runForgot(form({ email: "A@Example.com" }), client, EN)).toBe(
      `/account/forgot?status=${ACCOUNT_STATUS.checkEmail}`,
    )
    expect(auth.requestPasswordReset).toHaveBeenCalledWith({ email: "a@example.com" })
    auth.requestPasswordReset.mockRejectedValue(new Error("boom"))
    expect(await runForgot(form({ email: "a@example.com" }), client, EN)).toBe(
      "/account/forgot?error=request_failed",
    )
  })
})

describe("runReset", () => {
  it("confirms the reset and sends the user to sign-in", async () => {
    const { client, auth } = fakeClient()
    expect(await runReset(form({ token: "otk_1", password: "new-password-1" }), client, EN)).toBe(
      `/account/sign-in?status=${ACCOUNT_STATUS.passwordReset}`,
    )
    expect(auth.confirmPasswordReset).toHaveBeenCalledWith({
      token: "otk_1",
      password: "new-password-1",
    })
  })

  it("keeps the token (never the password) for a retry and rejects a missing token", async () => {
    const { client, auth } = fakeClient()
    auth.confirmPasswordReset.mockRejectedValue(new Error("expired"))
    expect(await runReset(form({ token: "otk_1", password: "new-password-1" }), client, EN)).toBe(
      `/account/reset?error=${ACCOUNT_ERROR.resetFailed}&token=otk_1`,
    )
    expect(await runReset(form({ token: "", password: "new-password-1" }), client, EN)).toBe(
      `/account/reset?error=${ACCOUNT_ERROR.missingToken}`,
    )
    expect(await runReset(form({ token: "otk_1", password: "short" }), client, EN)).toBe(
      `/account/reset?error=${ACCOUNT_ERROR.invalidPassword}&token=otk_1`,
    )
  })
})

describe("deletion request", () => {
  it("requests erasure and returns to the overview with a known status", async () => {
    const { client, account } = fakeClient()
    expect(await runRequestDeletion(client, EN)).toBe(
      `/account?status=${ACCOUNT_STATUS.deletionRequested}`,
    )
    expect(account.requestDeletion).toHaveBeenCalled()
  })

  it("reports a failed request without claiming a date", async () => {
    const { client, account } = fakeClient()
    account.requestDeletion.mockRejectedValue(new Error("boom"))
    expect(await runRequestDeletion(client, EN)).toBe(
      `/account?error=${ACCOUNT_ERROR.requestFailed}`,
    )
  })

  it("cancels a pending request and reports a failure", async () => {
    const { client, account } = fakeClient()
    expect(await runCancelDeletion(client, EN)).toBe(
      `/account?status=${ACCOUNT_STATUS.deletionCancelled}`,
    )
    expect(account.cancelDeletion).toHaveBeenCalled()
    account.cancelDeletion.mockRejectedValue(new Error("boom"))
    expect(await runCancelDeletion(client, EN)).toBe(
      `/account?error=${ACCOUNT_ERROR.requestFailed}`,
    )
  })
})

describe("runVerify", () => {
  it("verifies on POST and returns to sign-in", async () => {
    const { client, auth } = fakeClient()
    expect(await runVerify(form({ token: "tok_1" }), client, EN)).toBe(
      `/account/sign-in?status=${ACCOUNT_STATUS.emailVerified}`,
    )
    expect(auth.verifyEmail).toHaveBeenCalledWith({ token: "tok_1" })
  })

  it("keeps the token on a failure and rejects a missing token", async () => {
    const { client, auth } = fakeClient()
    auth.verifyEmail.mockRejectedValue(new Error("bad"))
    expect(await runVerify(form({ token: "tok_1" }), client, EN)).toBe(
      `/account/verify?error=${ACCOUNT_ERROR.verifyFailed}&token=tok_1`,
    )
    expect(await runVerify(form({}), client, EN)).toBe(
      `/account/verify?error=${ACCOUNT_ERROR.missingToken}`,
    )
  })
})

it("account messages ignore keys inherited from Object.prototype", () => {
  expect(accountErrorMessage("sign_in_failed")).toContain("Incorrect")
  expect(accountErrorMessage("constructor") ?? accountStatusMessage("toString")).toBeNull()
})

import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import {
  isOneClick,
  runUnsubscribe,
  unsubscribeToken,
  unsubscribeTokenFromForm,
} from "./unsubscribePage"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function fakeClient() {
  const unsubscribe = vi.fn().mockResolvedValue({ ok: true })
  const client = { account: { consent: { unsubscribe } } } as unknown as ShopClient
  return { client, unsubscribe }
}

describe("unsubscribe page", () => {
  it("reads and trims the token from the query string", () => {
    expect(unsubscribeToken(new URL("https://shop.test/unsubscribe?token=%20abc.def%20"))).toBe(
      "abc.def",
    )
    expect(unsubscribeToken(new URL("https://shop.test/unsubscribe"))).toBe("")
  })

  it("prefers the form token and falls back to the query string", () => {
    const url = new URL("https://shop.test/unsubscribe?token=from-query")
    expect(unsubscribeTokenFromForm(form({ token: " from-form " }), url)).toBe("from-form")
    expect(unsubscribeTokenFromForm(form({}), url)).toBe("from-query")
    expect(unsubscribeTokenFromForm(form({ token: "   " }), url)).toBe("from-query")
  })

  it("recognizes the RFC 8058 one-click body", () => {
    expect(isOneClick(form({ "List-Unsubscribe": "One-Click" }))).toBe(true)
    expect(isOneClick(form({ token: "a.b" }))).toBe(false)
  })

  it("posts the trimmed token to the public shop route", async () => {
    const { client, unsubscribe } = fakeClient()
    await runUnsubscribe(client, " a.b ")
    expect(unsubscribe).toHaveBeenCalledWith({ token: "a.b" })
  })

  it("does nothing without a token and absorbs API failures", async () => {
    const { client, unsubscribe } = fakeClient()
    await runUnsubscribe(client, "  ")
    expect(unsubscribe).not.toHaveBeenCalled()

    unsubscribe.mockRejectedValueOnce(new Error("boom"))
    await expect(runUnsubscribe(client, "a.b")).resolves.toBeUndefined()
  })
})

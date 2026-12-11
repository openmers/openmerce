import { describe, expect, it, vi } from "vitest"
import { exportDataResponse } from "./accountPage"
import type { ShopClient } from "./api"

const context = { lang: "en", defaultLang: "en" }

function api(exportData: () => Promise<unknown>) {
  return { account: { exportData } } as unknown as ShopClient
}

describe("account data download", () => {
  it("answers a no-store JSON attachment and keeps renewed cookies", async () => {
    const visitor = { responseCookies: ["om_s=renewed; Path=/"] }
    const data = { profile: { email: "a@example.com" } }
    const response = await exportDataResponse(
      api(vi.fn().mockResolvedValue(data)),
      visitor,
      context,
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("content-disposition")).toContain("attachment")
    expect(response.headers.get("set-cookie")).toContain("om_s=renewed")
    expect(await response.json()).toEqual(data)
  })

  it("redirects back to the overview with an error when the API fails", async () => {
    const response = await exportDataResponse(
      api(vi.fn().mockRejectedValue(new Error("boom"))),
      {},
      context,
    )
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/account?error=request_failed")
  })
})

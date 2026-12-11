import { afterEach, describe, expect, it, vi } from "vitest"
import { createShopApi } from "./api"
import { requestClient } from "./requestHost"

describe("createShopApi without a visitor", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("forwards the request's client address and no cookie", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response("{}"))
    vi.stubGlobal("fetch", fetch)
    await requestClient.run({ clientAddress: "203.0.113.7" }, async () => {
      await createShopApi()
        .catalog.channelInfo()
        .catch(() => undefined)
    })
    const [url, init] = fetch.mock.calls[0] ?? []
    const headers = new Request(url as string, init).headers
    expect(headers.get("x-forwarded-for")).toBe("203.0.113.7")
    expect(headers.get("cookie")).toBeNull()
  })
})

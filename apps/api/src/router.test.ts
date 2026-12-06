import { ORPCError } from "@orpc/server"
import { describe, expect, it } from "vitest"
import type { ApiInitialContext } from "./orpc/base"
import { createApiClient } from "./router"

/**
 * Only what the root middleware reads before the channel lookup; an empty channel table makes the call
 * stop there, so the handler and the database are never reached. A real context is built by `app.ts`.
 */
function anonymousContext(over: Partial<ApiInitialContext> = {}): ApiInitialContext {
  return {
    platform: {} as ApiInitialContext["platform"],
    snapshot: { channels: [], byDomain: new Map(), version: 1 },
    invalidateChannels: () => {},
    api: "shop",
    host: "shop.test",
    channelHeader: null,
    now: 1_700_000_000_000,
    requestId: "req_test",
    reqHeaders: new Headers(),
    resHeaders: new Headers(),
    https: false,
    cacheParams: { products: [] },
    ...over,
  } as unknown as ApiInitialContext
}

describe("createApiClient", () => {
  it("exposes the router shape without a network hop", () => {
    const client = createApiClient(anonymousContext())

    expect(typeof client.shop.health).toBe("function")
    expect(typeof client.shop.catalog.list).toBe("function")
    expect(typeof client.admin.me).toBe("function")
  })

  it("runs the root middleware in-process and maps a domain error", async () => {
    const client = createApiClient(anonymousContext())

    const error = await client.shop.health().catch((failure: unknown) => failure)

    expect(error).toBeInstanceOf(ORPCError)
    expect((error as ORPCError<string, unknown>).code).toBe("CHANNEL_UNKNOWN")
  })
})

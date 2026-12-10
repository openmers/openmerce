import { createAdminClient, createShopClient } from "@openmers/contract/client"
import { ORPCError } from "@orpc/client"
import { describe, expect, it } from "vitest"

const ORIGIN = "https://api.test"

interface RecordedCall {
  url: string
  init: RequestInit
}

/** Records every request and answers with the oRPC RPC envelope `{ json: output }`. */
function fakeFetch(output: unknown = {}) {
  const calls: RecordedCall[] = []
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ json: output }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }
  return { calls, fetch }
}

/** Records every request and answers with a plain JSON body (the OpenAPI shape, no envelope). */
function fakeOpenApiFetch(body: unknown = {}) {
  const calls: RecordedCall[] = []
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }
  return { calls, fetch }
}

function singleCall(calls: RecordedCall[]): RecordedCall {
  const call = calls[0]
  if (!call) throw new Error("expected one request")
  return call
}

function bodyOf(call: RecordedCall): unknown {
  return JSON.parse(String(call.init.body))
}

describe("createShopClient", () => {
  it("GETs catalog reads from /api so the edge cache can answer them", async () => {
    const page = { items: [], nextCursor: null }
    const { calls, fetch } = fakeOpenApiFetch(page)
    const client = createShopClient({ origin: ORIGIN, fetch })

    await expect(client.catalog.list({})).resolves.toEqual(page)

    expect(calls).toHaveLength(1)
    const call = singleCall(calls)
    expect(call.url).toBe(`${ORIGIN}/api/catalog/list`)
    expect(call.init.method).toBe("GET")
    expect(call.init.body).toBeUndefined()
  })

  it("keeps a relative RPC URL when no origin is given (browser same-origin)", async () => {
    const { calls, fetch } = fakeOpenApiFetch({ ok: true, channel: "default" })
    const client = createShopClient({ fetch })

    await expect(client.health()).resolves.toEqual({ ok: true, channel: "default" })

    const call = singleCall(calls)
    expect(call.url).toBe("/rpc/shop/health")
    expect(bodyOf(call)).toEqual({})
  })

  it("resolves dynamic headers and forwards the credentials mode to the catalog GET", async () => {
    const { calls, fetch } = fakeOpenApiFetch({ items: [], nextCursor: null })
    const client = createShopClient({
      origin: ORIGIN,
      fetch,
      credentials: "include",
      headers: () => ({ "x-openmers-channel": "tr" }),
    })

    await client.catalog.list({})

    const call = singleCall(calls)
    expect(new Headers(call.init.headers).get("x-openmers-channel")).toBe("tr")
    expect(call.init.credentials).toBe("include")
  })

  it("serializes facet filters as repeated query params", async () => {
    const { calls, fetch } = fakeOpenApiFetch({ items: [], nextCursor: null })
    const client = createShopClient({ origin: ORIGIN, fetch })

    await client.catalog.list({ facets: ["color:red"], limit: 2 })

    expect(singleCall(calls).url).toBe(`${ORIGIN}/api/catalog/list?facets=color%3Ared&limit=2`)
  })

  it("honours an apiUrl override for a differently mounted catalog base", async () => {
    const { calls, fetch } = fakeOpenApiFetch({ items: [], nextCursor: null })
    const client = createShopClient({ origin: ORIGIN, fetch, apiUrl: "/v1" })

    await client.catalog.search({ q: "lamp" })

    expect(singleCall(calls).url).toBe(`${ORIGIN}/v1/catalog/search?q=lamp`)
  })

  it("kebab-cases camelCase catalog reads", async () => {
    const { calls, fetch } = fakeOpenApiFetch({ code: "main", defaultLang: "en", langs: ["en"] })
    const client = createShopClient({ origin: ORIGIN, fetch })

    await client.catalog.channelInfo()

    expect(singleCall(calls).url).toBe(`${ORIGIN}/api/catalog/channel-info`)
  })

  it("POSTs cart writes to /rpc/shop as plain JSON", async () => {
    const { calls, fetch } = fakeOpenApiFetch({ cart: null })
    const client = createShopClient({ origin: ORIGIN, fetch, headers: { "idempotency-key": "k" } })

    await expect(client.cart.applyCoupon({ code: "SPRING", version: 1 })).resolves.toEqual({
      cart: null,
    })

    const call = singleCall(calls)
    expect(call.url).toBe(`${ORIGIN}/rpc/shop/cart/applyCoupon`)
    expect(call.init.method).toBe("POST")
    expect(new Headers(call.init.headers).get("idempotency-key")).toBe("k")
    expect(bodyOf(call)).toEqual({ code: "SPRING", version: 1 })
  })

  it("throws a failure body as an ORPCError with its code, message and data", async () => {
    const fetch = async () =>
      new Response(JSON.stringify({ code: "CART_CHANGED", message: "stale", data: { v: 2 } }), {
        status: 409,
        headers: { "content-type": "application/json" },
      })
    const client = createShopClient({ origin: ORIGIN, fetch })

    const error = await client.cart.get().catch((failure: unknown) => failure)

    expect(error).toBeInstanceOf(ORPCError)
    expect(error).toMatchObject({ code: "CART_CHANGED", message: "stale", data: { v: 2 } })
  })
})

describe("createAdminClient", () => {
  it("POSTs admin reads to /rpc/admin without the shop prefix", async () => {
    const page = { items: [], nextCursor: null }
    const { calls, fetch } = fakeFetch(page)
    const client = createAdminClient({ origin: ORIGIN, fetch })

    await client.products.list({})

    const call = singleCall(calls)
    expect(call.url).toBe(`${ORIGIN}/rpc/admin/products/list`)
    expect(call.init.method).toBe("POST")
    expect(bodyOf(call)).toEqual({ json: {} })
  })

  it("honours a url override for a differently mounted API", async () => {
    const { calls, fetch } = fakeFetch({ id: "admin-1" })
    const client = createAdminClient({ origin: ORIGIN, fetch, url: "/api/admin" })

    await client.me()

    const call = singleCall(calls)
    expect(call.url).toBe(`${ORIGIN}/api/admin/me`)
    expect(call.init.body).toBeUndefined()
  })
})

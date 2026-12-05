import { createAdminClient, createShopClient } from "@openmers/contract/client"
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

function singleCall(calls: RecordedCall[]): RecordedCall {
  const call = calls[0]
  if (!call) throw new Error("expected one request")
  return call
}

function bodyOf(call: RecordedCall): unknown {
  return JSON.parse(String(call.init.body))
}

describe("createShopClient", () => {
  it("POSTs catalog reads to /rpc/shop with the input in the body", async () => {
    const page = { items: [], nextCursor: null }
    const { calls, fetch } = fakeFetch(page)
    const client = createShopClient({ origin: ORIGIN, fetch })

    await expect(client.catalog.list({ limit: 2 })).resolves.toEqual(page)

    expect(calls).toHaveLength(1)
    const call = singleCall(calls)
    expect(call.url).toBe(`${ORIGIN}/rpc/shop/catalog/list`)
    expect(call.init.method).toBe("POST")
    expect(bodyOf(call)).toEqual({ json: { limit: 2 } })
  })

  it("keeps a relative URL when no origin is given (browser same-origin)", async () => {
    const { calls, fetch } = fakeFetch({ ok: true, channel: "default" })
    const client = createShopClient({ fetch })

    await client.health()

    const call = singleCall(calls)
    expect(call.url).toBe("/rpc/shop/health")
    expect(call.init.body).toBeUndefined()
  })

  it("resolves dynamic headers and forwards the credentials mode", async () => {
    const { calls, fetch } = fakeFetch({ ok: true, channel: "tr" })
    const client = createShopClient({
      origin: ORIGIN,
      fetch,
      credentials: "include",
      headers: () => ({ "x-openmers-channel": "tr" }),
    })

    await client.health()

    const call = singleCall(calls)
    expect(new Headers(call.init.headers).get("x-openmers-channel")).toBe("tr")
    expect(call.init.credentials).toBe("include")
  })

  it("reaches procedures whose name starts with apply", async () => {
    const { calls, fetch } = fakeFetch({ cart: null })
    const client = createShopClient({ origin: ORIGIN, fetch })

    await client.cart.applyCoupon({ code: "SPRING", version: 1 })

    const call = singleCall(calls)
    expect(call.url).toBe(`${ORIGIN}/rpc/shop/cart/applyCoupon`)
    expect(bodyOf(call)).toEqual({ json: { code: "SPRING", version: 1 } })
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

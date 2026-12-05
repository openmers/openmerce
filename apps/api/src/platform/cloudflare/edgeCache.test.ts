import { describe, expect, it } from "vitest"
import {
  createEdgeCache,
  type EdgeCacheStorage,
  edgeCacheKey,
  isSharedCacheable,
  NO_EDGE_CACHE,
  SEGMENT_PARAM,
} from "./edgeCache"

const URL_A = "https://shop.test/api/health?lang=en"

function publicResponse(body = "ok"): Response {
  return new Response(body, {
    status: 200,
    headers: { "cache-control": "public, max-age=30, s-maxage=60" },
  })
}

/** In-memory stand-in for `caches.default`; no Workers runtime involved. */
function fakeStorage() {
  const entries = new Map<string, Response>()
  const operations: string[] = []
  const storage: EdgeCacheStorage = {
    async match(request) {
      operations.push(`match ${request.url}`)
      return entries.get(request.url)?.clone()
    },
    async put(request, response) {
      operations.push(`put ${request.url}`)
      entries.set(request.url, response.clone())
    },
    async delete(request) {
      operations.push(`delete ${request.url}`)
      return entries.delete(request.url)
    },
  }
  return { entries, operations, storage }
}

describe("edgeCacheKey", () => {
  it("keeps the URL and adds the segment as a query parameter", () => {
    const key = edgeCacheKey(URL_A, "chn_1|en|USD|")
    expect(key).toContain("lang=en")
    expect(new URL(key).searchParams.get(SEGMENT_PARAM)).toBe("chn_1|en|USD|")
  })

  it("gives each segment a different key and replaces a caller-supplied segment", () => {
    const first = edgeCacheKey(URL_A, "a")
    const second = edgeCacheKey(URL_A, "b")
    expect(first).not.toBe(second)
    expect(edgeCacheKey(`${URL_A}&${SEGMENT_PARAM}=prize`, "a")).toBe(first)
  })

  it("drops the fragment and rejects an empty segment", () => {
    expect(edgeCacheKey(`${URL_A}#cart`, "a")).not.toContain("#")
    expect(() => edgeCacheKey(URL_A, "  ")).toThrow(RangeError)
  })
})

describe("isSharedCacheable", () => {
  it("accepts an explicit public lifetime", () => {
    expect(isSharedCacheable(publicResponse())).toBe(true)
    const noSharedTtl = new Response("ok", { headers: { "cache-control": "public, max-age=10" } })
    expect(isSharedCacheable(noSharedTtl)).toBe(true)
  })

  it("rejects private, no-store, missing lifetime, non-200 and Set-Cookie responses", () => {
    const cases = [
      new Response("ok", { headers: { "cache-control": "private, max-age=60" } }),
      new Response("ok", { headers: { "cache-control": "public, no-store, max-age=60" } }),
      new Response("ok", { headers: { "cache-control": "max-age=60" } }),
      new Response("ok", { headers: { "cache-control": "public, max-age=0" } }),
      new Response("missing", { status: 404, headers: { "cache-control": "public, max-age=60" } }),
      new Response("ok", {
        headers: { "cache-control": "public, max-age=60", "set-cookie": "om_s=abc; HttpOnly" },
      }),
    ]
    for (const response of cases) expect(isSharedCacheable(response)).toBe(false)
  })
})

describe("createEdgeCache", () => {
  it("stores and returns a copy per segment without consuming the caller's response", async () => {
    const fake = fakeStorage()
    const edge = createEdgeCache(fake.storage)
    const response = publicResponse("product")
    expect(await edge.put(URL_A, "segment-a", response)).toBe(true)
    expect(await response.text()).toBe("product")

    const hit = await edge.match(URL_A, "segment-a")
    expect(await hit?.text()).toBe("product")
    expect(await edge.match(URL_A, "segment-b")).toBeUndefined()
  })

  it("does not store a response that carries Set-Cookie", async () => {
    const fake = fakeStorage()
    const edge = createEdgeCache(fake.storage)
    const response = new Response("ok", {
      headers: { "cache-control": "public, max-age=60", "set-cookie": "om_s=abc" },
    })
    expect(await edge.put(URL_A, "a", response)).toBe(false)
    expect(fake.entries.size).toBe(0)
    expect(fake.operations).toEqual([])
  })

  it("ignores an empty segment and forgets by key", async () => {
    const fake = fakeStorage()
    const edge = createEdgeCache(fake.storage)
    expect(await edge.match(URL_A, "  ")).toBeUndefined()
    expect(await edge.put(URL_A, "  ", publicResponse())).toBe(false)

    await edge.put(URL_A, "a", publicResponse())
    expect(await edge.forget(URL_A, "a")).toBe(true)
    expect(await edge.match(URL_A, "a")).toBeUndefined()
  })

  it("misses and drops stores when the Cache API throws", async () => {
    const failing: EdgeCacheStorage = {
      async match() {
        throw new Error("cache down")
      },
      async put() {
        throw new Error("cache down")
      },
      async delete() {
        throw new Error("cache down")
      },
    }
    const edge = createEdgeCache(failing)
    expect(await edge.match(URL_A, "a")).toBeUndefined()
    expect(await edge.put(URL_A, "a", publicResponse())).toBe(false)
    expect(await edge.forget(URL_A, "a")).toBe(false)
  })

  it("the self-host cache is a no-op", async () => {
    expect(await NO_EDGE_CACHE.match(URL_A, "a")).toBeUndefined()
    expect(await NO_EDGE_CACHE.put(URL_A, "a", publicResponse())).toBe(false)
    expect(await NO_EDGE_CACHE.forget(URL_A, "a")).toBe(false)
  })
})

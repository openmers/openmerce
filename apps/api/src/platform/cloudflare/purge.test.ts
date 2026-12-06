import { describe, expect, it, vi } from "vitest"
import type { EdgeCacheStorage } from "./edgeCache"
import { createPurge, purgeTags } from "./purge"

function fakeEdge() {
  const deleted: string[] = []
  const edge: EdgeCacheStorage = {
    async match() {
      return undefined
    },
    async put() {},
    async delete(request) {
      deleted.push(request.url)
      return true
    },
  }
  return { edge, deleted }
}

function jsonResponse(status = 200, body = '{"success":true}') {
  return new Response(body, { status, headers: { "content-type": "application/json" } })
}

describe("purgeTags", () => {
  it("is a no-op without purge credentials", async () => {
    const fetchFn = vi.fn<typeof fetch>()
    expect(await purgeTags(["product:1"], { fetch: fetchFn })).toEqual({ ok: true })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it("posts named tags to the Cache purge API", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse())
    const outcome = await purgeTags(["product:1", "product:2"], {
      zoneId: "zone",
      apiToken: "token",
      fetch: fetchFn,
    })
    expect(outcome).toEqual({ ok: true })
    expect(fetchFn).toHaveBeenCalledOnce()
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.cloudflare.com/client/v4/zones/zone/purge_cache")
    expect(init.method).toBe("POST")
    expect(JSON.parse(String(init.body))).toEqual({ tags: ["product:1", "product:2"] })
  })

  it("splits tag lists into requests of at most 100", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse())
    const tags = Array.from({ length: 101 }, (_, i) => `tag:${i}`)
    expect(await purgeTags(tags, { zoneId: "z", apiToken: "t", fetch: fetchFn })).toEqual({
      ok: true,
    })
    expect(fetchFn).toHaveBeenCalledTimes(2)
    const bodies = fetchFn.mock.calls.map(
      (call) => JSON.parse(String((call[1] as RequestInit).body)).tags as string[],
    )
    expect(bodies.map((b) => b.length)).toEqual([100, 1])
  })

  it("evicts URL-shaped tags from the local cache with the segment key", async () => {
    const { edge, deleted } = fakeEdge()
    const outcome = await purgeTags(["https://shop.test/api/products?om_segment=a|en", "tag:1"], {
      zoneId: "z",
      apiToken: "t",
      edge,
      fetch: async () => jsonResponse(),
    })
    expect(outcome).toEqual({ ok: true })
    expect(deleted).toHaveLength(1)
    expect(new URL(deleted[0] as string).searchParams.get("om_segment")).toBe("a|en")
  })

  it("returns the error instead of throwing when the API rejects", async () => {
    const log = vi.fn()
    const outcome = await purgeTags(["tag:1"], {
      zoneId: "z",
      apiToken: "t",
      fetch: async () => jsonResponse(403, "denied"),
      log,
    })
    expect(outcome.ok).toBe(false)
    expect(log).toHaveBeenCalledOnce()
  })
})

describe("createPurge", () => {
  it("never rejects, even when fetch throws", async () => {
    const log = vi.fn()
    const purge = createPurge({
      zoneId: "z",
      apiToken: "t",
      fetch: async () => {
        throw new Error("network down")
      },
      log,
    })
    await expect(purge(["tag:1"])).resolves.toBeUndefined()
    expect(log).toHaveBeenCalled()
  })
})

import { describe, expect, it } from "vitest"
import { SEGMENT_PARAM } from "../platform/cloudflare/edgeCache"
import { purgeTags } from "../platform/cloudflare/purge"
import { channel, HOST, harness, tagPurgeFetch } from "./edgeCacheHarness"

describe("edgeCache middleware", () => {
  it("misses, stores a shared response and serves the next request from the cache", async () => {
    const h = harness([channel({ publicId: "chn_1", code: "main" })])

    const miss = await h.app.request(`http://${HOST}/api/health`, {
      headers: { "x-test-body": "cached" },
    })
    expect(miss.headers.get("x-om-edge")).toBe("miss")
    expect(await miss.text()).toBe("cached")
    await h.flush()
    expect(h.entries.size).toBe(1)

    const hit = await h.app.request(`http://${HOST}/api/health`)
    expect(hit.headers.get("x-om-edge")).toBe("hit")
    expect(hit.headers.get("cache-control")).toBe(miss.headers.get("cache-control"))
    expect(await hit.text()).toBe("cached")
  })

  it("never serves an authenticated request from the cache or stores its response", async () => {
    const h = harness([channel({ publicId: "chn_1", code: "main" })])
    const url = `http://${HOST}/api/health`

    await h.app.request(url, { headers: { "x-test-body": "anon" } })
    await h.flush()
    expect(h.entries.size).toBe(1)

    const cases: Record<string, string>[] = [
      { cookie: "om_s=customer", "x-test-body": "session" },
      { cookie: "om_a=admin", "x-test-body": "admin" },
      { authorization: "Bearer token", "x-test-body": "machine" },
    ]
    for (const headers of cases) {
      const response = await h.app.request(url, { headers })
      expect(response.headers.get("x-om-edge")).toBeNull()
      expect(await response.text()).toMatch(/session|admin|machine/)
    }
    await h.flush()
    expect(h.entries.size).toBe(1)
    expect(await (await h.app.request(url)).text()).toBe("anon")
  })

  it("never stores a Set-Cookie response", async () => {
    const h = harness([channel({ publicId: "chn_1", code: "main" })])
    const response = await h.app.request(`http://${HOST}/api/cookie`)

    expect(response.headers.get("set-cookie")).toContain("om_s=abc")
    expect(response.headers.get("x-om-edge")).toBeNull()
    await h.flush()
    expect(h.entries.size).toBe(0)
  })

  it("keeps two Hosts apart even when they resolve to the same segment", async () => {
    const h = harness([
      channel({ publicId: "chn_1", code: "main" }),
      channel({ publicId: "chn_1", code: "alias", domain: "other.test" }),
    ])

    const first = await h.app.request(`http://${HOST}/api/health`, {
      headers: { "x-test-body": "first-host" },
    })
    expect(first.headers.get("x-om-edge")).toBe("miss")
    await h.flush()

    const second = await h.app.request("http://other.test/api/health", {
      headers: { "x-test-body": "second-host" },
    })
    expect(second.headers.get("x-om-edge")).toBe("miss")
    expect(await second.text()).toBe("second-host")
    await h.flush()
    expect(h.entries.size).toBe(2)

    expect(await (await h.app.request(`http://${HOST}/api/health`)).text()).toBe("first-host")
    expect(await (await h.app.request("http://other.test/api/health")).text()).toBe("second-host")
  })

  it("keeps two segments of the same URL apart", async () => {
    const h = harness([
      channel({ publicId: "chn_1", code: "main" }),
      channel({ publicId: "chn_2", code: "b2b" }),
    ])
    const url = `http://${HOST}/api/health`

    await h.app.request(url, {
      headers: { "x-openmers-channel": "chn_1", "x-test-body": "segment-one" },
    })
    await h.app.request(url, {
      headers: { "x-openmers-channel": "chn_2", "x-test-body": "segment-two" },
    })
    await h.flush()
    expect(h.entries.size).toBe(2)

    const one = await h.app.request(url, { headers: { "x-openmers-channel": "chn_1" } })
    const two = await h.app.request(url, { headers: { "x-openmers-channel": "chn_2" } })
    expect(one.headers.get("x-om-edge")).toBe("hit")
    expect(two.headers.get("x-om-edge")).toBe("hit")
    expect(await one.text()).toBe("segment-one")
    expect(await two.text()).toBe("segment-two")
  })

  it("evicts the entry when a URL-shaped tag is purged", async () => {
    const h = harness([channel({ publicId: "chn_1", code: "main" })])
    const url = `http://${HOST}/api/health`

    await h.app.request(url, { headers: { "x-test-body": "before-purge" } })
    await h.flush()
    const [storedKey] = [...h.entries.keys()]
    expect(storedKey).toBeDefined()
    expect(new URL(storedKey as string).searchParams.get(SEGMENT_PARAM)).toBeTruthy()

    const outcome = await purgeTags([storedKey as string], { edge: h.storage })
    expect(outcome).toEqual({ ok: true })
    expect(h.entries.size).toBe(0)

    const miss = await h.app.request(url)
    expect(miss.headers.get("x-om-edge")).toBe("miss")
  })

  it("tags a catalog list with its products and a product tag purge evicts it", async () => {
    const h = harness([channel({ publicId: "chn_1", code: "main" })])
    const url = `http://${HOST}/api/catalog/list?limit=2`

    const miss = await h.app.request(url)
    expect(miss.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=300")
    expect(miss.headers.get("cache-tag")).toBe("catalog,product:prd_test")
    await h.flush()
    expect(h.entries.size).toBe(1)

    const purge = await purgeTags(["product:prd_test"], {
      zoneId: "zone",
      apiToken: "token",
      fetch: tagPurgeFetch(h.entries).fetch,
    })
    expect(purge).toEqual({ ok: true })
    expect(h.entries.size).toBe(0)
    expect((await h.app.request(url)).headers.get("x-om-edge")).toBe("miss")
  })
})

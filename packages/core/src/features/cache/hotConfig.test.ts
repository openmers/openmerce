import { describe, expect, it } from "vitest"
import { createHotCache } from "./hotConfig"

/** Minimal async `Cache` (the platform port) with call counters. */
function fakeCache(initial?: { key: string; value: unknown }) {
  const map = new Map<string, unknown>()
  if (initial) map.set(initial.key, initial.value)
  let gets = 0
  let sets = 0
  return {
    map,
    gets: () => gets,
    sets: () => sets,
    cache: {
      async get<T>(key: string): Promise<T | undefined> {
        gets += 1
        return map.get(key) as T | undefined
      },
      async set<T>(key: string, value: T): Promise<void> {
        sets += 1
        map.set(key, value)
      },
      async delete(key: string): Promise<void> {
        map.delete(key)
      },
    },
  }
}

describe("createHotCache", () => {
  it("loads once, then answers from memory inside the TTL with zero calls", async () => {
    let now = 1_000
    let loads = 0
    let versions = 0
    const fake = fakeCache()
    const hot = createHotCache({
      cache: fake.cache,
      key: "settings:global",
      version: async () => {
        versions += 1
        return 1
      },
      load: async () => {
        loads += 1
        return { currency: "USD" }
      },
      now: () => now,
    })

    expect(await hot.get()).toEqual({ currency: "USD" })
    expect(await hot.get()).toEqual({ currency: "USD" })
    expect(loads).toBe(1)
    expect(versions).toBe(1)
    expect(fake.sets()).toBe(1)

    // Still fresh: no version read either.
    now += 29_999
    expect(await hot.get()).toEqual({ currency: "USD" })
    expect(versions).toBe(1)
    expect(loads).toBe(1)
  })

  it("after the TTL revalidates the version and keeps memory when it did not change", async () => {
    let now = 0
    let loads = 0
    let versions = 0
    const fake = fakeCache()
    const hot = createHotCache({
      cache: fake.cache,
      key: "channels",
      version: async () => {
        versions += 1
        return 1
      },
      load: async () => {
        loads += 1
        return "v1"
      },
      now: () => now,
      ttlMs: 1_000,
    })

    await hot.get()
    now = 1_000
    expect(await hot.get()).toBe("v1")
    expect(versions).toBe(2)
    expect(loads).toBe(1)
    // The revalidation also renewed memory freshness.
    now = 1_500
    expect(await hot.get()).toBe("v1")
    expect(versions).toBe(2)
  })

  it("a version change ignores stale memory and stale KV, then loads once and rewrites KV", async () => {
    let now = 0
    let version = 1
    let loads = 0
    const fake = fakeCache({ key: "settings:global", value: { version: 1, value: "old-kv" } })
    const hot = createHotCache({
      cache: fake.cache,
      key: "settings:global",
      version: async () => version,
      load: async () => {
        loads += 1
        return "fresh"
      },
      now: () => now,
      ttlMs: 1_000,
    })

    // Cold memory: the version matches KV, so a new process does not query.
    expect(await hot.get()).toBe("old-kv")
    expect(loads).toBe(0)

    version = 2
    now = 1_000
    expect(await hot.get()).toBe("fresh")
    expect(loads).toBe(1)
    expect(fake.map.get("settings:global")).toEqual({ version: 2, value: "fresh" })
  })

  it("concurrent misses share a single load", async () => {
    let loads = 0
    const fake = fakeCache()
    const hot = createHotCache({
      cache: fake.cache,
      key: "channels",
      version: async () => 1,
      load: async () => {
        loads += 1
        return "v1"
      },
      now: () => 0,
    })
    expect(await Promise.all([hot.get(), hot.get(), hot.get()])).toEqual(["v1", "v1", "v1"])
    expect(loads).toBe(1)
  })

  it("a failing KV read or write falls through to load", async () => {
    let loads = 0
    const hot = createHotCache({
      cache: {
        get: async () => {
          throw new Error("kv down")
        },
        set: async () => {
          throw new Error("kv down")
        },
        delete: async () => undefined,
      },
      key: "channels",
      version: async () => 1,
      load: async () => {
        loads += 1
        return "v1"
      },
      now: () => 0,
    })
    expect(await hot.get()).toBe("v1")
    expect(await hot.get()).toBe("v1")
    expect(loads).toBe(1)
  })

  it("invalidate drops memory; the version decides whether a load is needed", async () => {
    const now = 0
    let loads = 0
    let versions = 0
    const fake = fakeCache()
    const hot = createHotCache({
      cache: fake.cache,
      key: "channels",
      version: async () => {
        versions += 1
        return 1
      },
      load: async () => {
        loads += 1
        return "v1"
      },
      now: () => now,
    })

    await hot.get()
    hot.invalidate()
    expect(await hot.get()).toBe("v1")
    // KV still has version 1: no second load.
    expect(loads).toBe(1)
    expect(versions).toBe(2)
  })
})

import { describe, expect, it } from "vitest"
import { createSessionCache, SESSION_CACHE_PREFIX } from "./sessionCache"

function fakeCache() {
  const map = new Map<string, unknown>()
  const ttls: Array<{ key: string; ttlSeconds?: number }> = []
  return {
    map,
    ttls,
    cache: {
      async get<T>(key: string): Promise<T | undefined> {
        return map.get(key) as T | undefined
      },
      async set<T>(key: string, value: T, opts?: { ttlSeconds?: number }): Promise<void> {
        ttls.push({ key, ttlSeconds: opts?.ttlSeconds })
        map.set(key, value)
      },
      async delete(key: string): Promise<void> {
        map.delete(key)
      },
    },
  }
}

describe("createSessionCache", () => {
  it("reads, writes and deletes under the session namespace with the default TTL", async () => {
    const fake = fakeCache()
    const sessions = createSessionCache<{ customerId: number }>({ cache: fake.cache })

    expect(await sessions.get("42")).toBeUndefined()
    await sessions.set("42", { customerId: 7 })
    expect(fake.map.get(`${SESSION_CACHE_PREFIX}42`)).toEqual({ customerId: 7 })
    expect(fake.ttls).toEqual([{ key: `${SESSION_CACHE_PREFIX}42`, ttlSeconds: 60 }])
    expect(await sessions.get("42")).toEqual({ customerId: 7 })

    await sessions.delete("42")
    expect(await sessions.get("42")).toBeUndefined()
  })

  it("supports a custom prefix and TTL", async () => {
    const fake = fakeCache()
    const sessions = createSessionCache<string>({
      cache: fake.cache,
      prefix: "admin-session:",
      ttlSeconds: 900,
    })
    await sessions.set("a1", "payload")
    expect(fake.map.get("admin-session:a1")).toBe("payload")
    expect(fake.ttls[0]?.ttlSeconds).toBe(900)
  })

  it("rejects an empty key and a non-positive TTL", async () => {
    const fake = fakeCache()
    const sessions = createSessionCache<string>({ cache: fake.cache })
    await expect(sessions.get("  ")).rejects.toThrow(RangeError)
    expect(() => createSessionCache({ cache: fake.cache, ttlSeconds: 0 })).toThrow(RangeError)
  })
})

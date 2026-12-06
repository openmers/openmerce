import { describe, expect, it, vi } from "vitest"
import type { KvBinding } from "./bindings"
import { createKvCache } from "./kv-cache"

function fakeKv(initial: Record<string, string> = {}) {
  const entries = new Map(Object.entries(initial))
  const puts: { key: string; ttl?: number }[] = []
  const kv: KvBinding = {
    async get(key) {
      return entries.get(key) ?? null
    },
    async put(key, value, opts) {
      entries.set(key, value)
      puts.push({ key, ttl: opts?.expirationTtl })
    },
    async delete(key) {
      entries.delete(key)
    },
  }
  return { kv, entries, puts }
}

describe("createKvCache", () => {
  it("writes JSON to KV with a TTL raised to the KV minimum", async () => {
    const { kv, entries, puts } = fakeKv()
    const cache = createKvCache(kv)
    await cache.set("config", { lang: "en" }, { ttlSeconds: 5 })
    expect(entries.get("config")).toBe('{"lang":"en"}')
    expect(puts).toEqual([{ key: "config", ttl: 60 }])
  })

  it("serves the second read from the request memory, not KV", async () => {
    const { kv } = fakeKv({ config: '{"lang":"tr"}' })
    const get = vi.spyOn(kv, "get")
    const cache = createKvCache(kv)
    expect(await cache.get("config")).toEqual({ lang: "tr" })
    expect(await cache.get("config")).toEqual({ lang: "tr" })
    expect(get).toHaveBeenCalledTimes(1)
  })

  it("keeps the memory map per request, never module-global", async () => {
    const first = createKvCache(undefined)
    const second = createKvCache(undefined)
    await first.set("key", "value")
    expect(await first.get("key")).toBe("value")
    expect(await second.get("key")).toBeUndefined()
  })

  it("deletes from both layers", async () => {
    const { kv, entries } = fakeKv({ key: '"value"' })
    const cache = createKvCache(kv)
    expect(await cache.get("key")).toBe("value")
    await cache.delete("key")
    expect(entries.has("key")).toBe(false)
    expect(await cache.get("key")).toBeUndefined()
  })

  it("treats KV errors as a miss instead of failing the request", async () => {
    const log = vi.fn()
    const broken: KvBinding = {
      async get() {
        throw new Error("kv down")
      },
      async put() {
        throw new Error("kv down")
      },
      async delete() {
        throw new Error("kv down")
      },
    }
    const cache = createKvCache(broken, { log })
    expect(await cache.get("key")).toBeUndefined()
    await cache.set("key", "value")
    await cache.delete("key")
    expect(log).toHaveBeenCalledTimes(3)
  })

  it("does not trust malformed JSON in KV", async () => {
    const { kv } = fakeKv({ key: "not json" })
    const log = vi.fn()
    const cache = createKvCache(kv, { log })
    expect(await cache.get("key")).toBeUndefined()
    expect(log).toHaveBeenCalledOnce()
  })
})

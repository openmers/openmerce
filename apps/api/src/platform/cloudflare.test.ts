import type { Storage } from "@openmers/core"
import { afterEach, describe, expect, it } from "vitest"
import { createCloudflarePlatform } from "./cloudflare"
import { createFakeD1, type FakeD1 } from "./cloudflare/fakeD1"

let fake: FakeD1 | undefined

afterEach(() => {
  fake?.close()
  fake = undefined
})

function fakeD1(): FakeD1 {
  if (!fake) fake = createFakeD1({ withSession: true })
  return fake
}

function memoryStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    async put(key, body) {
      entries.set(
        key,
        typeof body === "string" ? body : new TextDecoder().decode(body as ArrayBuffer),
      )
    },
    async get(key) {
      const value = entries.get(key)
      if (value === undefined) return null
      return {
        size: value.length,
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(value))
            controller.close()
          },
        }),
      }
    },
    async delete(key) {
      entries.delete(key)
    },
    async head(key) {
      const value = entries.get(key)
      return value === undefined ? null : { size: value.length }
    },
    url: (key) => `https://media.test/${key}`,
    async signedUrl(key) {
      return `https://media.test/${key}?signed`
    },
  }
}

describe("createCloudflarePlatform", () => {
  it("requires the D1 binding", () => {
    expect(() => createCloudflarePlatform({})).toThrow(/D1 binding/)
  })

  it("assembles the platform from env bindings", async () => {
    const { binding } = fakeD1()
    const platform = createCloudflarePlatform({ DB: binding })

    expect(
      await platform.atomic([{ sql: "insert into widget (name) values (?)", params: ["a"] }]),
    ).toEqual([1])
    expect(await platform.batch([{ sql: "select name from widget", params: [] }])).toEqual([
      [{ name: "a" }],
    ])
    expect(await platform.rateLimit("key")).toEqual({ ok: true })
    await expect(platform.enqueue({ type: "job" })).resolves.toBeUndefined()
    await expect(platform.purge(["product:1"])).resolves.toBeUndefined()
    expect(platform.collectBookmark()).toMatch(/^bm-/)
  })

  it("keeps the cache request-scoped and memory-only without a KV binding", async () => {
    const { binding } = fakeD1()
    const first = createCloudflarePlatform({ DB: binding })
    const second = createCloudflarePlatform({ DB: binding })
    await first.cache.set("key", "value")
    expect(await first.cache.get("key")).toBe("value")
    expect(await second.cache.get("key")).toBeUndefined()
  })

  it("uses the injected storage and fails loudly when none is bound", async () => {
    const { binding } = fakeD1()
    const passed = createCloudflarePlatform({ DB: binding }, { storage: memoryStorage() })
    await passed.storage.put("public/a.txt", "hello", { contentType: "text/plain" })
    expect(await passed.storage.head("public/a.txt")).toEqual({ size: 5 })

    const bare = createCloudflarePlatform({ DB: binding })
    await expect(bare.storage.get("public/a.txt")).rejects.toThrow(/no storage driver/)
  })

  it("forwards the queue binding and the rate limit binding", async () => {
    const { binding } = fakeD1()
    const sent: unknown[] = []
    const platform = createCloudflarePlatform({
      DB: binding,
      JOBS: { send: async (message) => void sent.push(message) },
      RATE_LIMITER: { limit: async () => ({ success: false }) },
    })
    await platform.enqueue({ type: "job" })
    expect(sent).toEqual([{ type: "job" }])
    expect(await platform.rateLimit("key")).toEqual({ ok: false, retryAfter: 60 })
  })
})

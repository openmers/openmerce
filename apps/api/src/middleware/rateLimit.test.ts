import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import type { AppEnv } from "../http/env"
import { clientOf, machineKeyId, rateLimit } from "./rateLimit"

const from = (headers: Record<string, string>) => (name: string) => headers[name]

const KEY_A = `omk_live_aaa${"0".repeat(56)}`
const KEY_B = `omk_live_bbb${"0".repeat(56)}`

/** Mounts the limiter on a bare app and records every bucket name it passes to the platform. */
function limiter() {
  const buckets: string[] = []
  const app = new Hono<AppEnv>()
  app.use("*", async (c, next) => {
    c.set("channel", "main")
    await next()
  })
  app.use(
    "*",
    rateLimit({
      platform: {
        rateLimit: async (key) => {
          buckets.push(key)
          return { ok: true }
        },
      },
    }),
  )
  app.get("*", (c) => c.text("ok"))
  const call = (headers: Record<string, string>) =>
    app.request("http://shop.test/api/products", { headers })
  return { buckets, call }
}

describe("clientOf", () => {
  const spoofed = from({
    "cf-connecting-ip": "198.51.100.1",
    "x-real-ip": "198.51.100.2",
    "x-forwarded-for": "198.51.100.3",
  })

  it("ignores forwarding headers from a public peer", () => {
    expect(clientOf(spoofed, "203.0.113.9")).toBe("203.0.113.9")
  })

  it("takes the last public hop behind a private peer", () => {
    const header = from({ "x-forwarded-for": "198.51.100.3, 203.0.113.7, 10.0.0.2" })
    expect(clientOf(header, "127.0.0.1")).toBe("203.0.113.7")
    expect(clientOf(header, "::ffff:10.0.0.5")).toBe("203.0.113.7")
    expect(clientOf(from({}), "127.0.0.1")).toBe("127.0.0.1")
  })

  it("reads cf-connecting-ip only on Workers or behind Cloudflare", () => {
    expect(clientOf(spoofed, undefined)).toBe("198.51.100.1")
    expect(clientOf(spoofed, "203.0.113.9", true)).toBe("198.51.100.1")
    expect(clientOf(spoofed, "127.0.0.1")).toBe("198.51.100.3")
  })
})

describe("machineKeyId", () => {
  it("returns only the non-secret display prefix of a machine key", () => {
    const id = machineKeyId(from({ authorization: `Bearer ${KEY_A}` }))
    expect(id).toBe("omk_live_aaa")
    expect(KEY_A.startsWith(id ?? "")).toBe(true)
  })

  it("ignores other schemes, other tokens and a missing header", () => {
    expect(machineKeyId(from({ authorization: "Bearer not-a-key" }))).toBeNull()
    expect(machineKeyId(from({ authorization: "Basic abc" }))).toBeNull()
    expect(machineKeyId(from({}))).toBeNull()
  })
})

describe("rate limit bucket", () => {
  it("counts a machine key against its own bucket and its client bucket", async () => {
    const { buckets, call } = limiter()
    await call({ authorization: `Bearer ${KEY_A}`, "x-real-ip": "203.0.113.5" })
    await call({ authorization: `Bearer ${KEY_B}`, "x-real-ip": "203.0.113.5" })
    expect(buckets).toEqual([
      "main:api:203.0.113.5",
      "main:api:key:omk_live_aaa",
      "main:api:203.0.113.5",
      "main:api:key:omk_live_bbb",
    ])
  })

  it("shares the key bucket across IPs and keeps the secret out", async () => {
    const { buckets, call } = limiter()
    await call({ authorization: `Bearer ${KEY_A}`, "x-real-ip": "203.0.113.5" })
    await call({ authorization: `Bearer ${KEY_A}`, "x-real-ip": "198.51.100.9" })
    expect(buckets[1]).toBe(buckets[3])
    expect(buckets.join()).not.toContain(KEY_A)
  })

  it("keeps the IP bucket for requests without a key", async () => {
    const { buckets, call } = limiter()
    await call({ "x-real-ip": "203.0.113.5" })
    await call({ "x-real-ip": "198.51.100.9" })
    expect(buckets).toEqual(["main:api:203.0.113.5", "main:api:198.51.100.9"])
  })
})

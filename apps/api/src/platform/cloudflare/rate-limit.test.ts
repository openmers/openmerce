import { describe, expect, it, vi } from "vitest"
import type { RateLimitBinding } from "./bindings"
import { createRateLimit } from "./rate-limit"

function fakeLimiter(results: boolean[] | Error) {
  const keys: string[] = []
  const binding: RateLimitBinding = {
    async limit({ key }) {
      keys.push(key)
      if (results instanceof Error) throw results
      return { success: results.shift() ?? true }
    },
  }
  return { binding, keys }
}

describe("createRateLimit", () => {
  it("maps a successful check to ok", async () => {
    const { binding, keys } = fakeLimiter([true])
    expect(await createRateLimit(binding)("channel:api:ip")).toEqual({ ok: true })
    expect(keys).toEqual(["channel:api:ip"])
  })

  it("reports retryAfter when the binding refuses", async () => {
    const first = fakeLimiter([false])
    expect(await createRateLimit(first.binding, { windowSeconds: 30 })("key")).toEqual({
      ok: false,
      retryAfter: 30,
    })
    const second = fakeLimiter([false])
    expect(await createRateLimit(second.binding)("key")).toEqual({ ok: false, retryAfter: 60 })
  })

  it("fails open and logs when the binding throws", async () => {
    const log = vi.fn()
    const { binding } = fakeLimiter(new Error("binding down"))
    expect(await createRateLimit(binding, { log })("key")).toEqual({ ok: true })
    expect(log).toHaveBeenCalledOnce()
  })

  it("passes every request when no binding is configured", async () => {
    expect(await createRateLimit(undefined)("key")).toEqual({ ok: true })
  })
})

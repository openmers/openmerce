import { expect, it } from "vitest"
import { assertSafePayload } from "./payloadGuard"

it("accepts plain payloads and rejects secrets and ctx", () => {
  expect(() => assertSafePayload({ orderId: "o1", items: [{ sku: "a" }] })).not.toThrow()
  expect(() => assertSafePayload({ user: { apiKey: "x" } })).toThrow(/payload\.user\.apiKey/)
  expect(() => assertSafePayload([{ password: "x" }])).toThrow()
  expect(() => assertSafePayload({ ctx: {} })).toThrow()
})

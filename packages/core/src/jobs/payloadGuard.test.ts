import { expect, it } from "vitest"
import { assertSafePayload } from "./payloadGuard"

it("accepts plain payloads and rejects secrets and ctx", () => {
  expect(() => assertSafePayload({ orderId: "o1", items: [{ sku: "a" }] })).not.toThrow()
  expect(() => assertSafePayload({ user: { apiKey: "x" } })).toThrow(/payload\.user\.apiKey/)
  expect(() => assertSafePayload([{ password: "x" }])).toThrow()
  expect(() => assertSafePayload({ ctx: {} })).toThrow()
})

it("lets an event carry its allowed secret-named keys", () => {
  expect(() => assertSafePayload({ token: "t" }, ["token"])).not.toThrow()
  expect(() => assertSafePayload({ token: "t", password: "p" }, ["token"])).toThrow()
})

it('with "any" only a raw request context is rejected', () => {
  expect(() => assertSafePayload({ token: "t" }, "any")).not.toThrow()
  expect(() => assertSafePayload({ a: { ctx: {} } }, "any")).toThrow()
})

import { expect, it } from "vitest"
import { backoffSeconds } from "../sync/backoff"
import { verifyErpHmac } from "./verifyHmac"

const base = {
  secret: "k",
  body: '{"a":1}',
  timestamp: "1700000000",
  signature: "1b6ad1bc9bf48c52ce01939866d5877c6cc4e87ddad27e16673cb8c4964394a3",
  nowSeconds: 1700000100,
}

it("accepts a fresh valid signature and rejects stale, forged or malformed ones", async () => {
  expect(await verifyErpHmac(base)).toBe(true)
  expect(await verifyErpHmac({ ...base, nowSeconds: 1700000400 })).toBe(false)
  expect(await verifyErpHmac({ ...base, body: "{}" })).toBe(false)
  expect(await verifyErpHmac({ ...base, signature: "zz" })).toBe(false)
  expect(await verifyErpHmac({ ...base, timestamp: "x" })).toBe(false)
})

it("backs off exponentially with a cap and jitter", () => {
  expect(backoffSeconds(0, () => 0)).toBe(30)
  expect(backoffSeconds(2, () => 0)).toBe(120)
  expect(backoffSeconds(20, () => 0)).toBe(3600)
  expect(backoffSeconds(0, () => 0.99)).toBe(37)
})

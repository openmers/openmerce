import { describe, expect, it } from "vitest"
import {
  type ExternalTaxAmount,
  type ExternalTaxInput,
  type ExternalTaxPort,
  quoteWithFallback,
} from "./externalTaxPort"

const input: ExternalTaxInput = {
  address: { country: "TR", region: "34" },
  lines: [{ id: "line-1", amount: 1000, category: "standard" }],
}

const internal: ExternalTaxAmount[] = [{ id: "line-1", tax: 200, rateBp: 2000 }]
const internalCalc = () => internal

function portReturning(quote: ExternalTaxPort["quote"]): ExternalTaxPort {
  return { quote }
}

describe("quoteWithFallback", () => {
  it("returns the external quote and marks the source", async () => {
    const external = [{ id: "line-1", tax: 180, rateBp: 1800 }]
    const port = portReturning(async () => ({ ok: true, taxes: external }))

    await expect(quoteWithFallback(port, input, internalCalc)).resolves.toEqual({
      source: "external",
      taxes: external,
    })
  })

  it("falls back when the service refuses the quote", async () => {
    const port = portReturning(async () => ({ ok: false, reason: "unsupported region" }))

    await expect(quoteWithFallback(port, input, internalCalc)).resolves.toEqual({
      source: "fallback",
      taxes: internal,
    })
  })

  it("falls back when the service throws", async () => {
    const port = portReturning(async () => {
      throw new Error("network down")
    })

    await expect(quoteWithFallback(port, input, internalCalc)).resolves.toEqual({
      source: "fallback",
      taxes: internal,
    })
  })

  it("falls back on timeout and clears the timer", async () => {
    let cleared = false
    const timer = (fn: () => void) => {
      queueMicrotask(fn)
      return () => {
        cleared = true
      }
    }
    const port = portReturning(() => new Promise(() => {}))

    await expect(
      quoteWithFallback(port, input, internalCalc, { timeoutMs: 5, setTimer: timer }),
    ).resolves.toEqual({ source: "fallback", taxes: internal })
    expect(cleared).toBe(true)
  })

  it("passes the same input to the built-in calculator", async () => {
    let seen: ExternalTaxInput | undefined
    const port = portReturning(async () => ({ ok: false }))

    await quoteWithFallback(port, input, (value) => {
      seen = value
      return internal
    })

    expect(seen).toBe(input)
  })
})

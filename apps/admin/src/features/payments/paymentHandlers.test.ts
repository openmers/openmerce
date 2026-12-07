import { describe, expect, it } from "vitest"
import { findHandler, parseHandlerArgs } from "./paymentHandlers"

describe("parseHandlerArgs", () => {
  it("never turns an empty optional numeric into 0", () => {
    const def = findHandler("cashOnDelivery")
    if (!def) throw new Error("cashOnDelivery missing")
    const result = parseHandlerArgs(def, { fee: " " })
    expect(result.error).toBeUndefined()
    expect(result.args).toEqual({})
  })

  it("rejects an empty required numeric", () => {
    const def = findHandler("bankTransfer")
    if (!def) throw new Error("bankTransfer missing")
    const result = parseHandlerArgs(def, {
      accountName: "Ada",
      iban: "TR000000000000000000000000",
      expiresInHours: "",
    })
    expect(result.args).toBeUndefined()
    expect(result.error).toContain("expires")
  })

  it("validates the IBAN shape", () => {
    const def = findHandler("bankTransfer")
    if (!def) throw new Error("bankTransfer missing")
    const result = parseHandlerArgs(def, {
      accountName: "Ada",
      iban: "not-an-iban",
      expiresInHours: "72",
    })
    expect(result.args).toBeUndefined()
    expect(result.error).toContain("IBAN")
  })
})

it("accepts an IBAN pasted with spaces and lower case", () => {
  const def = findHandler("bankTransfer")
  if (!def) throw new Error("missing handler")
  const { args } = parseHandlerArgs(def, {
    accountName: "Acme",
    iban: "tr33 0006 1005 1978 6457 8413 26",
    expiresInHours: "72",
  })
  expect(args?.iban).toBe("TR330006100519786457841326")
})

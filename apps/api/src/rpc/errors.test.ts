import { RpcError } from "@openmers/contract"
import {
  CartError,
  CatalogIndexError,
  domainStatus,
  EntitlementError,
  TaxError,
} from "@openmers/core"
import { describe, expect, it } from "vitest"
import { errorStatusMap } from "./base"
import { toRpcError } from "./errors"

describe("toRpcError", () => {
  it("keeps the message, status and data of a domain error", () => {
    const field = { key: "name", reason: "REQUIRED" }
    const mapped = toRpcError(new CartError("PERSONALIZATION_INVALID", "gerekli", field))
    expect(mapped).toBeInstanceOf(RpcError)
    expect(mapped.code).toBe("INVALID_INPUT")
    expect(mapped.message).toBe("gerekli")
    expect(mapped.status).toBe(400)
    expect(mapped.data).toEqual({ field })
  })

  it("keeps a code that already matches the contract", () => {
    const mapped = toRpcError(new TaxError("NOT_FOUND", "vergi yok"))
    expect(mapped.code).toBe("NOT_FOUND")
    expect(mapped.message).toBe("vergi yok")
    expect(mapped.status).toBe(404)
  })

  it("maps catalog index input errors to BAD_REQUEST", () => {
    const mapped = toRpcError(new CatalogIndexError("INVALID_INPUT", "geçersiz imleç"))
    expect(mapped.code).toBe("BAD_REQUEST")
    expect(mapped.status).toBe(400)
  })

  it("rethrows non-domain errors unchanged", () => {
    const plain = new Error("boom")
    expect(() => toRpcError(plain)).toThrow(plain)
  })

  it("feeds the feature status tables into the handler status map", () => {
    expect(domainStatus().VAULT_ASLEEP).toBe(503)
    expect(errorStatusMap.VAULT_ASLEEP).toBe(503)
    expect(errorStatusMap.NOT_FOUND).toBe(404)
  })

  it("maps entitlement refusals to 402 and keeps the code", () => {
    const mapped = toRpcError(new EntitlementError("ENTITLEMENT_EXCEEDED", "orders.monthly"))
    expect(mapped.code).toBe("ENTITLEMENT_EXCEEDED")
    expect(mapped.status).toBe(402)
    expect(errorStatusMap.ENTITLEMENT_EXCEEDED).toBe(402)
    expect(errorStatusMap.ENTITLEMENT_DISABLED).toBe(402)
  })
})

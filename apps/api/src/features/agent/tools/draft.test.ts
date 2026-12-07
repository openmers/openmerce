import { describe, expect, it } from "vitest"
import { enforceDraft } from "./draft"

describe("enforceDraft products_upsertMany", () => {
  it("rejects an entry that publishes", () => {
    expect(enforceDraft("products_upsertMany", { items: [{ status: "active" }] })).toEqual({
      error: "DRAFT_ONLY",
    })
  })

  it("leaves the entries untouched so a live product is not unpublished", () => {
    const input = { items: [{ sku: "a" }] }
    expect(enforceDraft("products_upsertMany", input)).toEqual({ input })
  })
})

describe("enforceDraft payment methods", () => {
  it("forces an agent-created payment method disabled", () => {
    const input = { code: "cod", name: "Cash", handlerCode: "cashOnDelivery" }
    expect(enforceDraft("payment_methods_create", input)).toEqual({
      input: { ...input, enabled: false },
    })
  })

  it("rejects an agent enabling a payment method", () => {
    expect(
      enforceDraft("payment_methods_update", { code: "cod", patch: { enabled: true } }),
    ).toEqual({ error: "DRAFT_ONLY" })
  })

  it("leaves an update that does not enable it untouched", () => {
    const input = { code: "cod", patch: { name: "Cash" } }
    expect(enforceDraft("payment_methods_update", input)).toEqual({ input })
  })
})

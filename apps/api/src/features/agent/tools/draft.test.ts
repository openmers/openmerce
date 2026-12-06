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

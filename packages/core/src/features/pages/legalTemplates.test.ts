import { describe, expect, it } from "vitest"
import { LEGAL_TEMPLATES } from "./legalTemplates"

describe("LEGAL_TEMPLATES", () => {
  it("marks every draft as not legal text and keeps slugs unique", () => {
    expect(LEGAL_TEMPLATES.length).toBe(3)
    for (const t of LEGAL_TEMPLATES) expect(t.bodyMd).toContain("NOT LEGAL TEXT")
    expect(new Set(LEGAL_TEMPLATES.map((t) => t.slug)).size).toBe(3)
  })
})

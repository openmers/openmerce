import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, NOW } from "./testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("checkout legal snapshot", () => {
  it("records the approved legal page version on the order", async () => {
    const h = await commerceHarness(closers)
    h.run(
      "INSERT INTO pages (public_id, status, version, created_at, updated_at) VALUES ('pg_0000000001', 'published', 3, ?, ?)",
      NOW,
      NOW,
    )
    h.run(
      "INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at) VALUES ('global', 0, 'legal.pages', ?, ?, ?)",
      JSON.stringify({ terms: "pg_0000000001" }),
      NOW,
      NOW,
    )
    const c = h.client()
    await c.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
    const r = await c.call(
      "shop/checkout/reserve",
      { paymentMethod: "cod", email: "guest@example.com" },
      { "idempotency-key": "legal-key-0001" },
    )
    expect(r.status).toBe(200)
    const snapshot = JSON.parse(h.one<string>("SELECT legal_snapshot FROM orders"))
    expect(snapshot.legalPages).toEqual({ terms: { pageId: "pg_0000000001", version: 3 } })
  })
})

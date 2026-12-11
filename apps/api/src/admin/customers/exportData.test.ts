import { describe, expect, it } from "vitest"
import { guestPurchase, signedIn } from "../../shop/checkout/testHarness"
import { count, customerId, seedPii, withAdmin } from "./anonymize.testUtils"

describe("admin customers export data", () => {
  it("exports the customer's data without secrets and audits each export", async () => {
    const { h, owner } = await withAdmin()
    await guestPurchase(h, 1, "export@example.com")
    await guestPurchase(h, 1, "other@example.com")
    await signedIn(h, "export@example.com")
    const id = customerId(h, "export@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    seedPii(h, id)

    const r = await owner.call("admin/customers/exportData", { id: publicId })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({
      profile: { id: publicId, email: "export@example.com", firstName: "Alice" },
      paymentMethods: [{ id: "cpm_anon" }],
    })
    expect(r.json.orders).toHaveLength(1)
    const body = JSON.stringify(r.json)
    for (const secret of ["tok_secret", "call me", "prt_hash", "handoff_hash", '"z":3']) {
      expect(body).not.toContain(secret)
    }
    expect(body).not.toContain("other@example.com")
    expect(
      count(
        h,
        "SELECT count(*) FROM audit_log WHERE action = 'customers:export' AND entity_public_id = ?",
        publicId,
      ),
    ).toBe(1)
  })

  it("requires customers:read_pii", async () => {
    const { h, restricted } = await withAdmin(["customers:read"])
    await guestPurchase(h, 1, "export-ro@example.com")
    const publicId = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'export-ro@example.com'",
    )
    if (!restricted) throw new Error("restricted admin missing")
    const rc = h.client()
    expect((await rc.call("admin/auth/login", restricted)).status).toBe(200)
    expect((await rc.call("admin/customers/exportData", { id: publicId })).status).toBe(403)
    expect(count(h, "SELECT count(*) FROM audit_log WHERE action = 'customers:export'")).toBe(0)
  })

  it("reads an unknown customer as NOT_FOUND", async () => {
    const { owner } = await withAdmin()
    expect((await owner.call("admin/customers/exportData", { id: "cus_missing" })).status).toBe(404)
  })
})

import { describe, expect, it } from "vitest"
import { guestPurchase } from "../../shop/checkout/testHarness"
import { count, customerId, withAdmin } from "./anonymize.testUtils"

describe("admin customers legal hold", () => {
  it("sets and clears the hold, shows it on the profile and blocks anonymization", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "hold@example.com")
    const id = customerId(h, "hold@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)

    const on = await a.call("admin/customers/setLegalHold", { id: publicId, on: true })
    expect(on.json).toEqual({ ok: true, changed: true })
    expect((await a.call("admin/customers/setLegalHold", { id: publicId, on: true })).json).toEqual(
      { ok: true, changed: false },
    )
    expect(count(h, "SELECT count(*) FROM audit_log WHERE action = 'customers:legal_hold'")).toBe(1)
    const profile = await a.call("admin/customers/get", { id: publicId })
    expect(profile.json).toMatchObject({
      customer: { legalHold: true, deletionRequestedAt: null },
    })
    const anon = await a.call("admin/customers/anonymize", { id: publicId })
    expect(anon.status).toBe(409)
    expect(anon.json).toMatchObject({ code: "LEGAL_HOLD" })

    const off = await a.call("admin/customers/setLegalHold", { id: publicId, on: false })
    expect(off.json).toEqual({ ok: true, changed: true })
    expect(h.one<number>("SELECT legal_hold FROM customers WHERE id = ?", id)).toBe(0)
  })

  it("requires customers:write", async () => {
    const { h, restricted } = await withAdmin(["customers:read"])
    await guestPurchase(h, 1, "hold-ro@example.com")
    const publicId = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'hold-ro@example.com'",
    )
    if (!restricted) throw new Error("restricted admin missing")
    const rc = h.client()
    expect((await rc.call("admin/auth/login", restricted)).status).toBe(200)
    const r = await rc.call("admin/customers/setLegalHold", { id: publicId, on: true })
    expect(r.status).toBe(403)
  })
})

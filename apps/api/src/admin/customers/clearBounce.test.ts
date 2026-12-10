import { insertChannel } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { guestPurchase, NOW } from "../../shop/checkout/testHarness"
import { count, customerId, withAdmin } from "./anonymize.testUtils"

describe("admin customers clear bounce", () => {
  it("clears the mark, shows it on the profile and audits each real change once", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "bounce@example.com")
    const id = customerId(h, "bounce@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    h.run("UPDATE customers SET email_bounced_at = ? WHERE id = ?", NOW, id)

    const before = await a.call("admin/customers/get", { id: publicId })
    expect(before.json).toMatchObject({ customer: { emailBouncedAt: NOW } })

    const cleared = await a.call("admin/customers/clearBounce", { id: publicId })
    expect(cleared.json).toEqual({ ok: true, changed: true })
    expect(
      h.one<number | null>("SELECT email_bounced_at FROM customers WHERE id = ?", id),
    ).toBeNull()
    expect(
      count(
        h,
        "SELECT count(*) FROM audit_log WHERE action = 'customers:clear_bounce' AND entity_public_id = ?",
        publicId,
      ),
    ).toBe(1)
    const after = await a.call("admin/customers/get", { id: publicId })
    expect(after.json).toMatchObject({ customer: { emailBouncedAt: null } })

    const again = await a.call("admin/customers/clearBounce", { id: publicId })
    expect(again.json).toEqual({ ok: true, changed: false })
    expect(count(h, "SELECT count(*) FROM audit_log WHERE action = 'customers:clear_bounce'")).toBe(
      1,
    )
  })

  it("requires customers:write", async () => {
    const { h, restricted } = await withAdmin(["customers:read"])
    await guestPurchase(h, 1, "bounce-ro@example.com")
    const publicId = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'bounce-ro@example.com'",
    )
    if (!restricted) throw new Error("restricted admin missing")
    const rc = h.client()
    expect((await rc.call("admin/auth/login", restricted)).status).toBe(200)
    expect((await rc.call("admin/customers/clearBounce", { id: publicId })).status).toBe(403)
  })

  it("reads a customer in another channel as NOT_FOUND", async () => {
    const { h, owner: a } = await withAdmin()
    await insertChannel(
      h.platform,
      {
        publicId: "chn_bounce_other",
        code: "bounce-other",
        defaultCurrency: "USD",
        currencies: ["USD"],
        defaultLang: "en",
        langs: ["en"],
      },
      NOW,
    )
    const id = h.run(
      `INSERT INTO customers (public_id, email, email_normalized, source, email_bounced_at, created_at, updated_at)
       VALUES ('cus_bounce_other', 'bounce-other@example.com', 'bounce-other@example.com', 'checkout', ?, ?, ?)`,
      NOW,
      NOW,
      NOW,
    )
    h.run(
      "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, (SELECT id FROM channels WHERE code = 'bounce-other'), ?)",
      id,
      NOW,
    )

    const r = await a.call("admin/customers/clearBounce", { id: "cus_bounce_other" })
    expect(r.status).toBe(404)
    expect(h.one<number>("SELECT email_bounced_at FROM customers WHERE id = ?", id)).toBe(NOW)
  })
})

import { insertChannel } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { guestPurchase, NOW, signedIn } from "../../shop/checkout/testHarness"
import { count, customerId, withAdmin } from "./anonymize.testUtils"

describe("admin customers state", () => {
  it("disables, revokes sessions and re-enables, auditing each real change once", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "state@example.com")
    await signedIn(h, "state@example.com")
    const id = customerId(h, "state@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    expect(count(h, "SELECT count(*) FROM sessions WHERE customer_id = ?", id)).toBe(1)

    const disabled = await a.call("admin/customers/disable", { id: publicId })
    expect(disabled.status).toBe(200)
    expect(disabled.json).toEqual({ ok: true, changed: true })
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("disabled")
    expect(count(h, "SELECT count(*) FROM sessions WHERE customer_id = ?", id)).toBe(0)
    expect(
      count(
        h,
        "SELECT count(*) FROM audit_log WHERE action = 'customers:disable' AND entity_public_id = ?",
        publicId,
      ),
    ).toBe(1)

    const again = await a.call("admin/customers/disable", { id: publicId })
    expect(again.json).toEqual({ ok: true, changed: false })
    expect(count(h, "SELECT count(*) FROM audit_log WHERE action = 'customers:disable'")).toBe(1)

    const enabled = await a.call("admin/customers/enable", { id: publicId })
    expect(enabled.json).toEqual({ ok: true, changed: true })
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("active")
    expect(
      count(
        h,
        "SELECT count(*) FROM audit_log WHERE action = 'customers:enable' AND entity_public_id = ?",
        publicId,
      ),
    ).toBe(1)
  })

  it("refuses an anonymized customer", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "anon-state@example.com")
    const id = customerId(h, "anon-state@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    h.run("UPDATE customers SET state = 'anonymized' WHERE id = ?", id)

    const r = await a.call("admin/customers/enable", { id: publicId })
    expect(r.status).toBe(409)
    expect(r.json).toMatchObject({ code: "CUSTOMER_ANONYMIZED" })
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("anonymized")
  })

  it("requires customers:write", async () => {
    const { h, restricted } = await withAdmin(["customers:read"])
    await guestPurchase(h, 1, "no-write@example.com")
    const publicId = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'no-write@example.com'",
    )
    if (!restricted) throw new Error("restricted admin missing")
    const rc = h.client()
    expect((await rc.call("admin/auth/login", restricted)).status).toBe(200)
    expect((await rc.call("admin/customers/disable", { id: publicId })).status).toBe(403)
    expect((await rc.call("admin/customers/enable", { id: publicId })).status).toBe(403)
  })

  it("reads a customer in another channel as NOT_FOUND", async () => {
    const { h, owner: a } = await withAdmin()
    await insertChannel(
      h.platform,
      {
        publicId: "chn_state_other",
        code: "state-other",
        defaultCurrency: "USD",
        currencies: ["USD"],
        defaultLang: "en",
        langs: ["en"],
      },
      NOW,
    )
    const id = h.run(
      `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
       VALUES ('cus_state_other', 'state-other@example.com', 'state-other@example.com', 'checkout', ?, ?)`,
      NOW,
      NOW,
    )
    h.run(
      "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, (SELECT id FROM channels WHERE code = 'state-other'), ?)",
      id,
      NOW,
    )

    const r = await a.call("admin/customers/disable", { id: "cus_state_other" })
    expect(r.status).toBe(404)
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("active")
  })
})

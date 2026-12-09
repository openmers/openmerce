import { insertChannel } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { guestPurchase, NOW } from "../../shop/checkout/testHarness"
import { customerId, withAdmin } from "./anonymize.testUtils"

describe("admin customers anonymize guards", () => {
  it("refuses a legal hold and leaves the row untouched", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "hold@example.com")
    const id = customerId(h, "hold@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    h.run("UPDATE customers SET legal_hold = 1 WHERE id = ?", id)

    const r = await a.call("admin/customers/anonymize", { id: publicId })
    expect(r.status).toBe(409)
    expect(r.json).toMatchObject({ code: "LEGAL_HOLD" })
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("active")
  })

  it("reads a customer in another channel as NOT_FOUND", async () => {
    const { h, owner: a } = await withAdmin()
    await insertChannel(
      h.platform,
      {
        publicId: "chn_other",
        code: "other",
        defaultCurrency: "USD",
        currencies: ["USD"],
        defaultLang: "en",
        langs: ["en"],
      },
      NOW,
    )
    const id = h.run(
      `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
       VALUES ('cus_other', 'other@example.com', 'other@example.com', 'checkout', ?, ?)`,
      NOW,
      NOW,
    )
    h.run(
      "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, (SELECT id FROM channels WHERE code = 'other'), ?)",
      id,
      NOW,
    )

    const r = await a.call("admin/customers/anonymize", { id: "cus_other" })
    expect(r.status).toBe(404)
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("active")
  })

  it("requires customers:write", async () => {
    const { h, restricted } = await withAdmin(["customers:read"])
    await guestPurchase(h, 1, "perm@example.com")
    const publicId = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'perm@example.com'",
    )
    if (!restricted) throw new Error("restricted admin missing")
    const rc = h.client()
    expect((await rc.call("admin/auth/login", restricted)).status).toBe(200)
    expect((await rc.call("admin/customers/anonymize", { id: publicId })).status).toBe(403)
  })
})

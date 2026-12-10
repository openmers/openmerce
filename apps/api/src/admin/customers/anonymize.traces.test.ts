import { describe, expect, it } from "vitest"
import { guestPurchase, NOW } from "../../shop/checkout/testHarness"
import { closeOrders, count, customerId, withAdmin } from "./anonymize.testUtils"

describe("admin customers anonymize: delivery traces", () => {
  it("rewrites log recipients and drops or blanks outbox payloads that carry the address", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "trace@example.com")
    const id = customerId(h, "trace@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    closeOrders(h, id)
    const adminId = h.one<number>("SELECT id FROM admin_users LIMIT 1")
    h.run(
      `INSERT INTO customer_notes (public_id, customer_id, author_id, body, created_at, updated_at)
       VALUES ('cnt_trace', ?, ?, 'call me', ?, ?)`,
      id,
      adminId,
      NOW,
      NOW,
    )
    h.run("INSERT INTO customer_tags (customer_id, tag) VALUES (?, 'vip')", id)
    h.run(
      `INSERT INTO notification_log (type, channel, sales_channel_id, recipient, status, outbox_public_id, created_at)
       VALUES ('order.placed', 'email', 1, 'trace@example.com', 'sent', 'obx_t1', ?)`,
      NOW,
    )
    const job = (pid: string, status: string, who: string) =>
      h.run(
        `INSERT INTO outbox (public_id, kind, event, payload, status, priority, next_attempt_at, created_at, updated_at)
         VALUES (?, 'event', 'x.y', ?, ?, 5, ?, ?, ?)`,
        pid,
        JSON.stringify({ to: who }),
        status,
        NOW,
        NOW,
        NOW,
      )
    job("obx_pending", "pending", "trace@example.com")
    job("obx_sent", "sent", "trace@example.com")
    job("obx_other", "pending", "someone@example.com")

    expect((await a.call("admin/customers/anonymize", { id: publicId })).status).toBe(200)

    expect(
      h.one<string>("SELECT recipient FROM notification_log WHERE outbox_public_id = 'obx_t1'"),
    ).toBe(`anon+${id}@invalid`)
    expect(count(h, "SELECT count(*) FROM outbox WHERE public_id = 'obx_pending'")).toBe(0)
    expect(h.one<string>("SELECT payload FROM outbox WHERE public_id = 'obx_sent'")).toBe("{}")
    expect(count(h, "SELECT count(*) FROM outbox WHERE public_id = 'obx_other'")).toBe(1)
    expect(count(h, "SELECT count(*) FROM customer_notes WHERE customer_id = ?", id)).toBe(0)
    expect(count(h, "SELECT count(*) FROM customer_tags WHERE customer_id = ?", id)).toBe(0)
  })
})

import { describe, expect, it } from "vitest"
import { insertCustomer, NOW, type Setup, setup } from "../merge/__testing__/seed"
import { clearBounce } from "./clearBounce"

const audits = (s: Setup, action: string) =>
  s.conn.prepare("SELECT count(*) FROM audit_log WHERE action = ?").pluck().get(action)

const bouncedAt = (s: Setup, id: number) =>
  s.conn.prepare("SELECT email_bounced_at FROM customers WHERE id = ?").pluck().get(id)

describe("clearBounce", () => {
  it("clears the mark, audits once and keeps the consent withdrawal", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    s.conn.prepare("UPDATE customers SET email_bounced_at = ? WHERE id = ?").run(NOW, c.id)
    s.conn
      .prepare(
        `INSERT INTO consents (customer_id, channel, purpose, status, source, reason, created_at)
         VALUES (?, 'email', 'marketing', 'withdrawn', 'bounce', '550 no such user', ?)`,
      )
      .run(c.id, NOW)

    const result = await clearBounce(s.platform, {
      customerPublicId: c.publicId,
      channelId: s.channelId,
      now: NOW + 10,
      requestId: "req-clear",
    })

    expect(result).toEqual({ changed: true })
    expect(bouncedAt(s, c.id)).toBeNull()
    expect(audits(s, "customers:clear_bounce")).toBe(1)
    expect(
      s.conn.prepare("SELECT status, source FROM consents WHERE customer_id = ?").all(c.id),
    ).toEqual([{ status: "withdrawn", source: "bounce" }])
    expect(
      s.conn
        .prepare("SELECT status FROM customer_consent_state WHERE customer_id = ?")
        .pluck()
        .get(c.id),
    ).toBeUndefined()
  })

  it("is idempotent: an address that is not bounced writes no audit row", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })

    expect(
      (
        await clearBounce(s.platform, {
          customerPublicId: c.publicId,
          channelId: s.channelId,
        })
      ).changed,
    ).toBe(false)
    expect(audits(s, "customers:clear_bounce")).toBe(0)
  })

  it("refuses anonymized and merged customers and an out-of-channel row", async () => {
    const s = await setup()
    const anonymized = insertCustomer(s.conn, {
      channelIds: [s.channelId],
      state: "anonymized",
    })
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merged = insertCustomer(s.conn, {
      channelIds: [s.channelId],
      state: "disabled",
      mergedInto: keep.id,
    })
    const hidden = insertCustomer(s.conn, { channelIds: [s.otherChannelId] })

    await expect(
      clearBounce(s.platform, {
        customerPublicId: anonymized.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_ANONYMIZED" })
    await expect(
      clearBounce(s.platform, {
        customerPublicId: merged.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_MERGED" })
    await expect(
      clearBounce(s.platform, {
        customerPublicId: hidden.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    expect(audits(s, "customers:clear_bounce")).toBe(0)
  })
})

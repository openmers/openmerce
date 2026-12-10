import { describe, expect, it } from "vitest"
import { insertCustomer, NOW, type Setup, setup } from "../merge/__testing__/seed"
import { applyBounce } from "./applyBounce"
import { canSendMarketing, currentConsent, customerConsent, recordConsent } from "./recordConsent"

const ctxOf = (s: Setup, now = NOW) => ({ platform: s.platform, now, requestId: "req-1" })
const emailOf = (publicId: string) => `${publicId}@example.com`

const rows = (s: Setup, customerId: number) =>
  s.conn
    .prepare(
      "SELECT status, source, reason, text_version FROM consents WHERE customer_id = ? ORDER BY id",
    )
    .all(customerId)

describe("consent log", () => {
  it("appends every decision and reads the latest one", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    expect(await currentConsent(s.platform, emailOf(c.publicId))).toBeNull()

    await recordConsent(ctxOf(s), {
      customerId: c.id,
      granted: true,
      source: "checkout",
      textVersion: "v1",
    })
    await recordConsent(ctxOf(s), { customerId: c.id, granted: false, source: "account" })

    expect(rows(s, c.id)).toEqual([
      { status: "granted", source: "checkout", reason: null, text_version: "v1" },
      { status: "withdrawn", source: "account", reason: null, text_version: null },
    ])
    // same timestamp: the later row still wins
    expect(await currentConsent(s.platform, ` ${emailOf(c.publicId).toUpperCase()} `)).toEqual({
      granted: false,
      source: "account",
      createdAt: NOW,
    })
    expect((await customerConsent(s.platform, c.id))?.granted).toBe(false)
    expect(
      s.conn.prepare("SELECT status FROM customer_consent_state WHERE customer_id = ?").all(c.id),
    ).toEqual([{ status: "withdrawn" }])
  })

  it("canSendMarketing needs a granted latest consent and a deliverable address", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const email = emailOf(c.publicId)
    expect(await canSendMarketing(s.platform, email)).toBe(false)
    expect(await canSendMarketing(s.platform, "not-an-email")).toBe(false)

    await recordConsent(ctxOf(s), { customerId: c.id, granted: true, source: "account" })
    expect(await canSendMarketing(s.platform, email)).toBe(true)

    expect(await applyBounce(ctxOf(s, NOW + 1), email, "550 mailbox unavailable")).toBe(true)
    expect(await canSendMarketing(s.platform, email)).toBe(false)
  })
})

describe("applyBounce", () => {
  it("marks the address once and logs a bounce withdrawal with the reason", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const email = emailOf(c.publicId)

    expect(await applyBounce(ctxOf(s), email, "550 no such user")).toBe(true)
    expect(await applyBounce(ctxOf(s, NOW + 5), email, "again")).toBe(false)
    expect(await applyBounce(ctxOf(s), "nobody@example.com", "x")).toBe(false)
    expect(await applyBounce(ctxOf(s), "bad address", "x")).toBe(false)

    expect(
      s.conn.prepare("SELECT email_bounced_at FROM customers WHERE id = ?").pluck().get(c.id),
    ).toBe(NOW)
    expect(rows(s, c.id)).toEqual([
      { status: "withdrawn", source: "bounce", reason: "550 no such user", text_version: null },
    ])
  })
})

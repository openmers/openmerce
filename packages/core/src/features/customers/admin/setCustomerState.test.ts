import { describe, expect, it } from "vitest"
import { insertCustomer, NOW, type Setup, setup } from "../merge/__testing__/seed"
import { setCustomerState } from "./setCustomerState"

function signIn(s: Setup, customerId: number, n: number): number {
  const userId = Number(
    s.conn
      .prepare(
        `INSERT INTO users (name, email, email_verified, session_version, created_at, updated_at)
         VALUES ('U', ?, 1, 0, ?, ?)`,
      )
      .run(`user-state${n}@example.com`, NOW, NOW).lastInsertRowid,
  )
  s.conn.prepare("UPDATE customers SET user_id = ? WHERE id = ?").run(userId, customerId)
  s.conn
    .prepare(
      `INSERT INTO sessions (user_id, token, expires_at, customer_id, group_ids, price_list_ids,
         session_version, created_at, updated_at) VALUES (?, ?, ?, ?, '[]', '[]', 0, ?, ?)`,
    )
    .run(userId, `tok_state${n}`, NOW + 86_400_000, customerId, NOW, NOW)
  return userId
}

const sessionCount = (s: Setup, customerId: number) =>
  s.conn.prepare("SELECT count(*) FROM sessions WHERE customer_id = ?").pluck().get(customerId)

const audits = (s: Setup, action: string) =>
  s.conn.prepare("SELECT count(*) FROM audit_log WHERE action = ?").pluck().get(action)

const stateOf = (s: Setup, id: number) =>
  s.conn.prepare("SELECT state FROM customers WHERE id = ?").pluck().get(id)

describe("setCustomerState", () => {
  it("disables an active customer, revokes sessions and audits it", async () => {
    const s = await setup()
    const customer = insertCustomer(s.conn, { channelIds: [s.channelId] })
    signIn(s, customer.id, 1)
    expect(sessionCount(s, customer.id)).toBe(1)

    const result = await setCustomerState(s.platform, {
      customerPublicId: customer.publicId,
      channelId: s.channelId,
      action: "disable",
    })

    expect(result).toEqual({ changed: true })
    expect(stateOf(s, customer.id)).toBe("disabled")
    expect(sessionCount(s, customer.id)).toBe(0)
    expect(audits(s, "customers:disable")).toBe(1)
  })

  it("re-enables a disabled customer and audits it", async () => {
    const s = await setup()
    const customer = insertCustomer(s.conn, { channelIds: [s.channelId], state: "disabled" })

    const result = await setCustomerState(s.platform, {
      customerPublicId: customer.publicId,
      channelId: s.channelId,
      action: "enable",
    })

    expect(result).toEqual({ changed: true })
    expect(stateOf(s, customer.id)).toBe("active")
    expect(audits(s, "customers:enable")).toBe(1)
  })

  it("is idempotent: the same state is a no-op with a single audit row", async () => {
    const s = await setup()
    const customer = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const input = {
      customerPublicId: customer.publicId,
      channelId: s.channelId,
      action: "disable" as const,
    }

    expect((await setCustomerState(s.platform, input)).changed).toBe(true)
    expect((await setCustomerState(s.platform, input)).changed).toBe(false)
    expect(audits(s, "customers:disable")).toBe(1)
  })

  it("never changes an anonymized customer", async () => {
    const s = await setup()
    const customer = insertCustomer(s.conn, { channelIds: [s.channelId], state: "anonymized" })

    await expect(
      setCustomerState(s.platform, {
        customerPublicId: customer.publicId,
        channelId: s.channelId,
        action: "enable",
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_ANONYMIZED" })
    expect(stateOf(s, customer.id)).toBe("anonymized")
    expect(audits(s, "customers:enable")).toBe(0)
  })

  it("refuses a merged alias and an out-of-channel customer", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merged = insertCustomer(s.conn, {
      channelIds: [s.channelId],
      state: "disabled",
      mergedInto: keep.id,
    })
    const hidden = insertCustomer(s.conn, { channelIds: [s.otherChannelId] })

    await expect(
      setCustomerState(s.platform, {
        customerPublicId: merged.publicId,
        channelId: s.channelId,
        action: "enable",
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_MERGED" })
    await expect(
      setCustomerState(s.platform, {
        customerPublicId: hidden.publicId,
        channelId: s.channelId,
        action: "disable",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    expect(stateOf(s, hidden.id)).toBe("active")
  })
})

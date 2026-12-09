import { customers } from "@openmers/db"
import { describe, expect, it } from "vitest"
import {
  addGroupMember,
  addTag,
  DAY,
  insertCustomer,
  insertGroup,
  insertOrder,
  NOW,
  type Setup,
  setConsent,
  setDefaultShippingCountry,
  setup,
} from "./__testing__/seed"
import { compileRule } from "./compileRule"
import type { Rule } from "./ruleSchema"

async function matches(s: Setup, rule: Rule): Promise<number[]> {
  const condition = compileRule(rule, { now: NOW, channelId: s.channelId })
  const rows = await s.platform.db
    .select({ id: customers.id })
    .from(customers)
    .where(condition)
    .orderBy(customers.id)
  return rows.map((row) => row.id)
}

describe("compileRule money and counts", () => {
  it("matches VIP: total_paid >= 1000 and orders_count >= 5", async () => {
    const s = await setup()
    const vip = insertCustomer(s.conn)
    for (let n = 0; n < 5; n++) insertOrder(s, { customerId: vip, gross: 300 })
    // A cancelled order keeps the paid total and count untouched.
    insertOrder(s, { customerId: vip, gross: 9999, state: "cancelled" })

    const fewOrders = insertCustomer(s.conn)
    for (let n = 0; n < 4; n++) insertOrder(s, { customerId: fewOrders, gross: 300 })

    const lowSpend = insertCustomer(s.conn)
    for (let n = 0; n < 5; n++) insertOrder(s, { customerId: lowSpend, gross: 100 })

    const unpaid = insertCustomer(s.conn)
    for (let n = 0; n < 5; n++) insertOrder(s, { customerId: unpaid, paymentStatus: "awaiting" })

    const cancelledOnly = insertCustomer(s.conn)
    for (let n = 0; n < 4; n++) insertOrder(s, { customerId: cancelledOnly })
    insertOrder(s, { customerId: cancelledOnly, state: "cancelled" })

    const otherChannel = insertCustomer(s.conn)
    for (let n = 0; n < 5; n++)
      insertOrder(s, { customerId: otherChannel, channelId: s.otherChannelId, gross: 1000 })

    const rule: Rule = {
      all: [
        { field: "total_paid", currency: "USD", op: ">=", value: 1000 },
        { field: "orders_count", op: ">=", value: 5 },
      ],
    }
    expect(await matches(s, rule)).toEqual([vip])
  })

  it("matches Dormant: last_order_at older than 180 days and orders_count >= 1", async () => {
    const s = await setup()
    const old = insertCustomer(s.conn)
    insertOrder(s, { customerId: old, placedAt: NOW - 200 * DAY })
    const recent = insertCustomer(s.conn)
    insertOrder(s, { customerId: recent, placedAt: NOW - 100 * DAY })
    const none = insertCustomer(s.conn)
    const cancelledOnly = insertCustomer(s.conn)
    insertOrder(s, { customerId: cancelledOnly, placedAt: NOW - 200 * DAY, state: "cancelled" })

    const rule: Rule = {
      all: [
        { field: "last_order_at", op: "older_than_days", value: 180 },
        { field: "orders_count", op: ">=", value: 1 },
      ],
    }
    expect(await matches(s, rule)).toEqual([old])
    expect(none).toBeGreaterThan(0)
  })

  it("matches New: created_at within 30 days", async () => {
    const s = await setup()
    const fresh = insertCustomer(s.conn, { createdAt: NOW - 10 * DAY })
    const stale = insertCustomer(s.conn, { createdAt: NOW - 60 * DAY })
    const rule: Rule = { all: [{ field: "created_at", op: "within_days", value: 30 }] }
    expect(await matches(s, rule)).toEqual([fresh])
    expect(stale).toBeGreaterThan(0)
  })
})

describe("compileRule labels, nesting, consent, country", () => {
  it("handles tag in and not_in", async () => {
    const s = await setup()
    const vip = insertCustomer(s.conn)
    addTag(s, vip, "vip")
    const wholesale = insertCustomer(s.conn)
    addTag(s, wholesale, "wholesale")
    const both = insertCustomer(s.conn)
    addTag(s, both, "vip")
    addTag(s, both, "wholesale")
    const none = insertCustomer(s.conn)

    expect(await matches(s, { all: [{ field: "tag", op: "in", value: ["vip"] }] })).toEqual([
      vip,
      both,
    ])
    expect(await matches(s, { all: [{ field: "tag", op: "not_in", value: ["vip"] }] })).toEqual([
      wholesale,
      none,
    ])
  })

  it("handles group in by name", async () => {
    const s = await setup()
    const member = insertCustomer(s.conn)
    const outsider = insertCustomer(s.conn)
    const groupId = insertGroup(s, "wholesale")
    addGroupMember(s, groupId, member)
    expect(await matches(s, { all: [{ field: "group", op: "in", value: ["wholesale"] }] })).toEqual(
      [member],
    )
    expect(
      await matches(s, { all: [{ field: "group", op: "not_in", value: ["wholesale"] }] }),
    ).toEqual([outsider])
  })

  it("handles a nested any inside all", async () => {
    const s = await setup()
    const tagged = insertCustomer(s.conn)
    addTag(s, tagged, "vip")
    insertOrder(s, { customerId: tagged, gross: 10 })
    const spender = insertCustomer(s.conn)
    insertOrder(s, { customerId: spender, gross: 200 })
    const neither = insertCustomer(s.conn)
    insertOrder(s, { customerId: neither, gross: 50 })

    const rule: Rule = {
      all: [
        { field: "orders_count", op: ">=", value: 1 },
        {
          any: [
            { field: "tag", op: "in", value: ["vip"] },
            { field: "total_paid", currency: "USD", op: ">=", value: 100 },
          ],
        },
      ],
    }
    expect(await matches(s, rule)).toEqual([tagged, spender])
  })

  it("matches current consent state", async () => {
    const s = await setup()
    const granted = insertCustomer(s.conn)
    setConsent(s, granted, "email", "marketing", "granted")
    const withdrawn = insertCustomer(s.conn)
    setConsent(s, withdrawn, "email", "marketing", "withdrawn")
    const otherChannel = insertCustomer(s.conn)
    setConsent(s, otherChannel, "sms", "marketing", "granted")

    const rule: Rule = {
      all: [{ field: "consent", channel: "email", purpose: "marketing", value: "granted" }],
    }
    expect(await matches(s, rule)).toEqual([granted])
  })

  it("matches default shipping country", async () => {
    const s = await setup()
    const german = insertCustomer(s.conn)
    setDefaultShippingCountry(s, german, "DE")
    const dutch = insertCustomer(s.conn)
    setDefaultShippingCountry(s, dutch, "NL")
    const noAddress = insertCustomer(s.conn)
    const rule: Rule = { all: [{ field: "country", op: "in", value: ["DE"] }] }
    expect(await matches(s, rule)).toEqual([german])
    expect(noAddress).toBeGreaterThan(0)
  })
})

import { issueGuestToken } from "@openmers/core"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, type Harness, NOW } from "../checkout/testHarness"
import { deliveredOrder } from "./testOrder"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

let n = 0
const key = () => ({ "idempotency-key": `guest-ret-${++n}-000` })

/** Two delivered orders of one guest customer, each with its own token. */
async function guestOrders(h: Harness) {
  const customerId = h.run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_guest', 'g@example.com', 'g@example.com', 'checkout', ?, ?)`,
    NOW,
    NOW,
  )
  const a = deliveredOrder(h, customerId, 2)
  const b = deliveredOrder(h, customerId, 1)
  const ctx = { platform: h.platform, now: NOW }
  return {
    a: { ...a, token: await issueGuestToken(ctx, a.orderId) },
    b: { ...b, token: await issueGuestToken(ctx, b.orderId) },
  }
}

/** Every row of every table, so a raw token anywhere in storage shows up. */
function dump(h: Harness): string {
  const tables = h.sqlite.write
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as { name: string }[]
  return JSON.stringify(
    tables.map(({ name }) => h.sqlite.write.prepare(`SELECT * FROM "${name}"`).all()),
  )
}

describe("guest returns", () => {
  it("lets a token holder request and list returns for its own order, idempotently", async () => {
    const h = await commerceHarness(closers)
    const { a } = await guestOrders(h)
    const guest = h.client()
    const body = { token: a.token, lines: [{ orderLineId: a.lineId, quantity: 1 }], kind: "other" }
    const headers = key()

    const first = await guest.call("shop/returns/request", body, headers)
    expect(first.status).toBe(200)
    const replay = await guest.call("shop/returns/request", body, headers)
    expect(replay.json.id).toBe(first.json.id)
    expect(h.one<number>("SELECT count(*) FROM returns")).toBe(1)

    const list = await guest.call("shop/returns/list", { token: a.token })
    expect(list.json.items).toMatchObject([{ id: first.json.id, orderId: a.orderId }])

    // Same rules as customers: no more than the delivered quantity.
    const tooMany = await guest.call(
      "shop/returns/request",
      { ...body, lines: [{ orderLineId: a.lineId, quantity: 2 }] },
      key(),
    )
    expect(tooMany.status).toBe(400)
    expect(dump(h)).not.toContain(a.token)
  })

  it("refuses another order, another channel and revoked tokens as 404", async () => {
    const h = await commerceHarness(closers)
    const { a, b } = await guestOrders(h)
    const guest = h.client()
    const lines = [{ orderLineId: a.lineId, quantity: 1 }]

    // Token of B naming order A, and token of B used on A's lines.
    const crossId = await guest.call(
      "shop/returns/request",
      { token: b.token, orderId: a.orderId, lines, kind: "other" },
      key(),
    )
    expect(crossId.status).toBe(404)
    expect(
      (await guest.call("shop/returns/list", { token: b.token, orderId: a.orderId })).status,
    ).toBe(404)
    const crossLine = await guest.call(
      "shop/returns/request",
      { token: b.token, lines, kind: "other" },
      key(),
    )
    expect(crossLine.status).toBe(400)

    // An order id alone is never enough without a session.
    expect(
      (
        await guest.call(
          "shop/returns/request",
          { orderId: a.orderId, lines, kind: "other" },
          key(),
        )
      ).status,
    ).toBe(401)

    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", a.orderId)
    const otherChannel = { token: a.token, lines, kind: "other" }
    expect((await guest.call("shop/returns/request", otherChannel, key())).status).toBe(404)
    expect((await guest.call("shop/returns/list", { token: a.token })).status).toBe(404)

    h.run("UPDATE order_guest_access SET revoked_at = ?", NOW)
    expect((await guest.call("shop/returns/list", { token: b.token })).status).toBe(404)
    expect(h.one<number>("SELECT count(*) FROM returns")).toBe(0)
  })

  it("follows the channel's customer request setting", async () => {
    const h = await commerceHarness(closers)
    const { a } = await guestOrders(h)
    const adm = await admin(h)
    await adm.call("admin/returns/settings/update", {
      maxDays: 14,
      description: "",
      customerCanRequest: false,
      autoApprove: false,
    })
    const r = await h
      .client()
      .call(
        "shop/returns/request",
        { token: a.token, lines: [{ orderLineId: a.lineId, quantity: 1 }], kind: "withdrawal" },
        key(),
      )
    expect(r.status).toBe(403)
    expect(r.json.code).toBe("CUSTOMER_RETURNS_DISABLED")
  })
})

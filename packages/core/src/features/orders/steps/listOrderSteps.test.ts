import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel, loadChannels } from "../../channels"
import { listOrderSteps, ORDER_STEP_ERROR_MAX } from "./listOrderSteps"

const NOW = 1_700_000_000_000

type Seed = { platform: ReturnType<typeof sqlitePlatform>; channelId: number }

async function setup(getDb: () => Database.Database): Promise<Seed> {
  const conn = getDb()
  const platform = sqlitePlatform(conn)
  await createDefaultChannel(
    platform,
    { publicId: "chn_steps", code: "main", domain: "shop.test" },
    NOW,
  )
  const channel = (await loadChannels(platform))[0]
  if (!channel) throw new Error("channel missing")
  const run = (text: string, ...args: unknown[]) => conn.prepare(text).run(...args).lastInsertRowid
  const payment = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('pm_steps', 'pm_steps', 0, 'manual', ?, ?)`,
    NOW,
    NOW,
  )
  const customer = run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_steps', 'steps@example.com', 'steps@example.com', 'checkout', ?, ?)`,
    NOW,
    NOW,
  )
  const order = (publicId: string, number: string) => {
    const reservation = run(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
         payment_method_id, status, expires_at, created_at, updated_at)
       VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      `rsv_${publicId}`,
      channel.id,
      payment,
      NOW,
      NOW,
      NOW,
    )
    return run(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status,
         lang, state, placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'USD', 1000, 200, 1200, 0, 0, 'awaiting', 'en', 'placed', ?, ?)`,
      publicId,
      number,
      channel.id,
      customer,
      reservation,
      NOW,
      NOW,
    )
  }
  order("ord_steps", "2026-1")
  order("ord_other", "2026-2")

  const outbox = (
    publicId: string,
    event: string,
    payload: object,
    over: Record<string, unknown>,
  ) => {
    run(
      `INSERT INTO outbox (public_id, kind, event, payload, status, attempts, priority,
         next_attempt_at, last_error, created_at, updated_at)
       VALUES (?, 'invoice', ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      publicId,
      event,
      JSON.stringify(payload),
      over.status ?? "pending",
      over.attempts ?? 0,
      over.nextAttemptAt ?? NOW,
      over.lastError ?? null,
      over.createdAt ?? NOW,
      over.updatedAt ?? NOW,
    )
  }
  outbox("evt_steps1", "order.placed", { order: "ord_steps" }, { createdAt: NOW })
  outbox(
    "evt_steps2",
    "invoice.issue",
    { order: "ord_steps", token: "secret-token", email: "buyer@example.com" },
    {
      status: "failed",
      attempts: 3,
      lastError: "provider offline",
      createdAt: NOW + 1,
      updatedAt: NOW + 2,
    },
  )
  outbox("evt_other", "order.placed", { order: "ord_other" }, {})
  return { platform, channelId: channel.id }
}

describeOnTargets("listOrderSteps", (getDb) => {
  it("lists only the order's outbox rows, oldest first, without payload bodies", async () => {
    const { platform, channelId } = await setup(getDb)
    const steps = await listOrderSteps(platform, { orderPublicId: "ord_steps", channelId })

    expect(steps.map((step) => step.id)).toEqual(["evt_steps1", "evt_steps2"])
    expect(steps[0]).toMatchObject({
      kind: "invoice",
      topic: "order.placed",
      status: "pending",
      attempts: 0,
      lastError: null,
    })
    expect(steps[1]).toMatchObject({
      topic: "invoice.issue",
      status: "failed",
      attempts: 3,
      lastError: "provider offline",
      createdAt: NOW + 1,
      updatedAt: NOW + 2,
    })
    const serialized = JSON.stringify(steps)
    expect(serialized).not.toContain("secret-token")
    expect(serialized).not.toContain("buyer@example.com")
    expect(serialized).not.toContain("payload")
  })

  it("clips a long error and returns nothing for another channel", async () => {
    const { platform, channelId } = await setup(getDb)
    await platform.atomic([
      {
        sql: `INSERT INTO outbox (public_id, kind, event, payload, status, attempts, priority,
          next_attempt_at, last_error, created_at, updated_at)
          VALUES ('evt_long', 'notify', 'order.emailed', '{"order":"ord_steps"}', 'dead', 10, 0, ?, ?, ?, ?)`,
        params: [NOW, "x".repeat(ORDER_STEP_ERROR_MAX + 50), NOW, NOW],
      },
    ])
    const steps = await listOrderSteps(platform, { orderPublicId: "ord_steps", channelId })
    const dead = steps.find((step) => step.id === "evt_long")
    expect(dead?.lastError).toHaveLength(ORDER_STEP_ERROR_MAX)
    expect(dead?.lastError?.endsWith("…")).toBe(true)

    const foreign = await listOrderSteps(platform, { orderPublicId: "ord_steps", channelId: 999 })
    expect(foreign).toEqual([])
  })
})

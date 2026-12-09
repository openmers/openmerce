import { channels } from "@openmers/db"
import { createChannel, openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../../channels"
import { readSetupChecklist, type SetupChecklist } from "./checklist"

const NOW = 1_700_000_000_000

async function prepare() {
  const conn = openTestDb()
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  await createChannel(p, { publicId: "chn_side", code: "side", isDefault: false }, NOW)
  const [main] = await p.db
    .select({ id: channels.id })
    .from(channels)
    .where(eq(channels.code, "main"))
  const [side] = await p.db
    .select({ id: channels.id })
    .from(channels)
    .where(eq(channels.code, "side"))
  if (!main || !side) throw new Error("channels were not seeded")
  return { conn, p, main: main.id, side: side.id }
}

const done = (result: SetupChecklist) =>
  Object.fromEntries(result.steps.map((step) => [step.key, step.done]))

function insertTaxCategory(conn: Database.Database) {
  return Number(
    conn
      .prepare(
        "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard', 'Standard', ?, ?)",
      )
      .run(NOW, NOW).lastInsertRowid,
  )
}

describe("setup checklist query", () => {
  it("flips every step when its row exists and pending follows the checklist order", async () => {
    const { conn, p, side } = await prepare()
    const read = (emailConfigured = false) =>
      readSetupChecklist(p, { channelId: side, emailConfigured })

    const initial = await read()
    expect(initial.steps.map((step) => step.key)).toEqual([
      "payment_method",
      "shipping_method",
      "product",
      "tax",
      "price_list",
      "domain",
      "email",
    ])
    expect(initial.pending).toEqual(initial.steps.map((step) => step.key))
    expect((await read(true)).pending).not.toContain("email")

    const method = conn
      .prepare(
        "INSERT INTO payment_methods (code, name, position, handler_code, enabled, created_at, updated_at) VALUES ('card', 'Card', 0, 'manual', 0, ?, ?)",
      )
      .run(NOW, NOW).lastInsertRowid
    conn
      .prepare(
        "INSERT INTO payment_method_channels (payment_method_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(method, side, NOW)
    expect(done(await read()).payment_method).toBe(false)
    conn.prepare("UPDATE payment_methods SET enabled = 1 WHERE id = ?").run(method)
    expect(done(await read()).payment_method).toBe(true)

    const category = insertTaxCategory(conn)
    const shipping = conn
      .prepare(
        "INSERT INTO shipping_methods (public_id, name, calculator_code, calculator_args, tax_category_id, created_at, updated_at) VALUES ('shm_1', 'Flat', 'flat', '{}', ?, ?, ?)",
      )
      .run(category, NOW, NOW).lastInsertRowid
    conn
      .prepare(
        "INSERT INTO shipping_method_channels (shipping_method_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(shipping, side, NOW)
    const afterShipping = done(await read())
    expect(afterShipping.shipping_method).toBe(true)
    expect(afterShipping.tax).toBe(true)

    const product = conn
      .prepare(
        "INSERT INTO products (public_id, status, version, created_at, updated_at) VALUES ('prod_1', 'active', 0, ?, ?)",
      )
      .run(NOW, NOW).lastInsertRowid
    conn
      .prepare("INSERT INTO product_channels (product_id, channel_id, created_at) VALUES (?, ?, ?)")
      .run(product, side, NOW)
    expect(done(await read()).product).toBe(true)

    const list = conn
      .prepare(
        "INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax, status, created_at, updated_at) VALUES ('pl_1', 'Base', ?, 'USD', 'base', 0, 0, 'active', ?, ?)",
      )
      .run(side, NOW, NOW).lastInsertRowid
    conn.prepare("UPDATE channels SET default_price_list_id = ? WHERE id = ?").run(list, side)
    expect(done(await read()).price_list).toBe(true)

    conn
      .prepare(
        "INSERT INTO channel_domains (channel_id, domain, is_primary, created_at, updated_at) VALUES (?, 'side.example', 1, ?, ?)",
      )
      .run(side, NOW, NOW)
    const final = await read(true)
    expect(done(final).domain).toBe(true)
    expect(final.pending).toEqual([])
  })

  it("channel-scoped steps ignore rows that belong to another channel", async () => {
    const { conn, p, main, side } = await prepare()
    const method = conn
      .prepare(
        "INSERT INTO payment_methods (code, name, position, handler_code, enabled, created_at, updated_at) VALUES ('card', 'Card', 0, 'manual', 1, ?, ?)",
      )
      .run(NOW, NOW).lastInsertRowid
    conn
      .prepare(
        "INSERT INTO payment_method_channels (payment_method_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(method, main, NOW)
    const category = insertTaxCategory(conn)
    const shipping = conn
      .prepare(
        "INSERT INTO shipping_methods (public_id, name, calculator_code, calculator_args, tax_category_id, created_at, updated_at) VALUES ('shm_1', 'Flat', 'flat', '{}', ?, ?, ?)",
      )
      .run(category, NOW, NOW).lastInsertRowid
    conn
      .prepare(
        "INSERT INTO shipping_method_channels (shipping_method_id, channel_id, created_at) VALUES (?, ?, ?)",
      )
      .run(shipping, main, NOW)
    const product = conn
      .prepare(
        "INSERT INTO products (public_id, status, version, created_at, updated_at) VALUES ('prod_1', 'active', 0, ?, ?)",
      )
      .run(NOW, NOW).lastInsertRowid
    conn
      .prepare("INSERT INTO product_channels (product_id, channel_id, created_at) VALUES (?, ?, ?)")
      .run(product, main, NOW)
    const list = conn
      .prepare(
        "INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax, status, created_at, updated_at) VALUES ('pl_1', 'Base', ?, 'USD', 'base', 0, 0, 'active', ?, ?)",
      )
      .run(main, NOW, NOW).lastInsertRowid
    conn.prepare("UPDATE channels SET default_price_list_id = ? WHERE id = ?").run(list, main)

    const mainDone = done(await readSetupChecklist(p, { channelId: main, emailConfigured: true }))
    expect(mainDone).toMatchObject({
      payment_method: true,
      shipping_method: true,
      product: true,
      price_list: true,
      domain: true,
      email: true,
    })

    const sideDone = done(await readSetupChecklist(p, { channelId: side, emailConfigured: false }))
    expect(sideDone).toMatchObject({
      payment_method: false,
      shipping_method: false,
      product: false,
      price_list: false,
      domain: false,
      email: false,
    })
  })
})

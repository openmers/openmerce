import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import type { CatalogCtx } from "../../catalog"
import { loadChannels } from "../../channels"
import { setPrices } from "./setPrices"

const NOW = Date.UTC(2026, 11, 7, 12)

type ChannelSeed = { id: number; code: string; currency: string; sync: boolean; list: string }

function seed(conn: Database.Database, input: { actingSync: boolean }) {
  const insertChannel = conn.prepare(
    `INSERT INTO channels (id, public_id, code, default_currency, currencies, langs,
      sync_prices, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertList = conn.prepare(
    `INSERT INTO price_lists (id, public_id, name, channel_id, currency, type, priority,
      includes_tax, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
  )
  const setDefault = conn.prepare("UPDATE channels SET default_price_list_id = ? WHERE id = ?")
  const channels: ChannelSeed[] = [
    { id: 1, code: "main", currency: "USD", sync: input.actingSync, list: "pl_main" },
    { id: 2, code: "second", currency: "USD", sync: false, list: "pl_second" },
    { id: 3, code: "euro", currency: "EUR", sync: false, list: "pl_euro" },
    { id: 4, code: "unlinked", currency: "USD", sync: false, list: "pl_unlinked" },
  ]
  for (const c of channels) {
    insertChannel.run(
      c.id,
      `chn_${c.code}`,
      c.code,
      c.currency,
      `["${c.currency}"]`,
      '["en"]',
      c.sync ? 1 : 0,
      NOW,
      NOW,
    )
    insertList.run(c.id, c.list, c.list, c.id, c.currency, "base", NOW, NOW)
    setDefault.run(c.id, c.id)
  }
  conn
    .prepare(
      "INSERT INTO tax_categories (id, code, name, created_at, updated_at) VALUES (1,'standard','Standard',?,?)",
    )
    .run(NOW, NOW)
  conn
    .prepare(
      "INSERT INTO products (id, public_id, status, version, created_at, updated_at) VALUES (1,'prod_1','active',0,?,?)",
    )
    .run(NOW, NOW)
  conn
    .prepare(
      `INSERT INTO product_variants (id, public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES (1,'var_1',1,'SKU-1',1,?,?)`,
    )
    .run(NOW, NOW)
  const assign = conn.prepare(
    "INSERT INTO variant_channels (variant_id, channel_id, created_at) VALUES (1, ?, ?)",
  )
  for (const channelId of [1, 2, 3]) assign.run(channelId, NOW)
}

async function setup(
  conn: Database.Database,
  input: { actingSync: boolean; sourceList?: string } = { actingSync: true },
) {
  const sourceList = input.sourceList ?? "pl_main"
  seed(conn, { actingSync: input.actingSync })
  if (sourceList !== "pl_main") {
    conn
      .prepare(
        `INSERT INTO price_lists (id, public_id, name, channel_id, currency, type, priority,
          includes_tax, created_at, updated_at) VALUES (9, 'pl_sale', 'Sale', 1, 'USD', 'sale', 0, 1, ?, ?)`,
      )
      .run(NOW, NOW)
  }
  const p = sqlitePlatform(conn)
  const channel = (await loadChannels(p)).find((c) => c.id === 1)
  if (!channel) throw new Error("no channel")
  const ctx: CatalogCtx = {
    platform: p,
    channel,
    actor: { type: "admin", id: 1, permissions: new Set(["prices:write"]) },
    now: NOW,
    requestId: "req_sync",
    lang: "en",
  }
  return ctx
}

const item = { variantPublicId: "var_1", amount: 1200, compareAtAmount: 1500 }
const row = (conn: Database.Database, listPublicId: string) =>
  conn
    .prepare(
      `SELECT pr.amount, pr.compare_at_amount AS compareAt, pr.currency
       FROM prices pr JOIN price_lists pl ON pl.id = pr.price_list_id
       WHERE pl.public_id = ? AND pr.variant_id = 1`,
    )
    .get(listPublicId) as { amount: number; compareAt: number | null; currency: string } | undefined

describeOnTargets("setPrices cross-channel sync", (getDb) => {
  it("sync off writes the source list only", async () => {
    const conn = getDb()
    const ctx = await setup(conn, { actingSync: false })
    const results = await setPrices(ctx, { priceListPublicId: "pl_main", items: [item] })
    expect(results).toEqual([
      { ok: true, index: 0, value: { variantPublicId: "var_1", minQty: 1 } },
    ])
    expect(row(conn, "pl_main")).toMatchObject({ amount: 1200, currency: "USD" })
    expect(row(conn, "pl_second")).toBeUndefined()
  })

  it("sync on copies to a same-currency channel that sells the variant, with an audit row", async () => {
    const conn = getDb()
    const ctx = await setup(conn)
    await setPrices(ctx, { priceListPublicId: "pl_main", items: [item] })
    expect(row(conn, "pl_second")).toMatchObject({ amount: 1200, compareAt: 1500, currency: "USD" })
    const audits = conn
      .prepare(
        "SELECT after FROM audit_log WHERE action = 'prices:write' AND entity_type = 'price_list' AND channel_id = 2",
      )
      .all() as { after: string }[]
    expect(audits).toHaveLength(1)
    expect(JSON.parse(audits[0]?.after ?? "{}")).toEqual({ syncedFrom: "pl_main", items: 1 })
  })

  it("does not copy to another currency or to a channel without the variant", async () => {
    const conn = getDb()
    const ctx = await setup(conn)
    await setPrices(ctx, { priceListPublicId: "pl_main", items: [item] })
    expect(row(conn, "pl_euro")).toBeUndefined()
    expect(row(conn, "pl_unlinked")).toBeUndefined()
    expect(
      conn.prepare("SELECT count(*) FROM audit_log WHERE channel_id IN (3, 4)").pluck().get(),
    ).toBe(0)
  })

  it("does not sync when the written list is not the acting channel's default", async () => {
    const conn = getDb()
    const ctx = await setup(conn, { actingSync: true, sourceList: "pl_sale" })
    await setPrices(ctx, { priceListPublicId: "pl_sale", items: [item] })
    expect(row(conn, "pl_sale")).toMatchObject({ amount: 1200, currency: "USD" })
    expect(row(conn, "pl_second")).toBeUndefined()
  })

  it("is idempotent across two identical calls", async () => {
    const conn = getDb()
    const ctx = await setup(conn)
    await setPrices(ctx, { priceListPublicId: "pl_main", items: [item] })
    await setPrices(ctx, { priceListPublicId: "pl_main", items: [{ ...item, amount: 1300 }] })
    expect(row(conn, "pl_second")).toMatchObject({ amount: 1300, compareAt: 1500 })
    expect(conn.prepare("SELECT count(*) FROM prices WHERE variant_id = 1").pluck().get()).toBe(2)
  })

  it("keeps per-item results for invalid and missing variants", async () => {
    const conn = getDb()
    const ctx = await setup(conn)
    const results = await setPrices(ctx, {
      priceListPublicId: "pl_main",
      items: [item, { variantPublicId: "var_missing", amount: 10 }, { ...item, amount: -1 }],
    })
    expect(results.map((r) => r.ok)).toEqual([true, false, false])
    expect(results[1]).toMatchObject({ ok: false, code: "NOT_FOUND" })
    expect(results[2]).toMatchObject({ ok: false, code: "INVALID_INPUT" })
  })
})

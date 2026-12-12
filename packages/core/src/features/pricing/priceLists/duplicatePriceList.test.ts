import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import type { CatalogCtx } from "../../catalog"
import { createDefaultChannel, loadChannels } from "../../channels"
import { createPriceList } from "./createPriceList"
import { duplicatePriceList } from "./duplicatePriceList"

const NOW = Date.UTC(2026, 11, 12, 12)

describeOnTargets("duplicatePriceList", (getDb) => {
  const setup = async () => {
    const db = getDb()
    const p = sqlitePlatform(db)
    await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
    const channel = (await loadChannels(p))[0]
    if (!channel) throw new Error("no channel")
    db.prepare(
      "INSERT INTO tax_categories (id, code, name, created_at, updated_at) VALUES (1,'standard','Standard',?,?)",
    ).run(NOW, NOW)
    db.prepare(
      "INSERT INTO products (id, public_id, status, version, created_at, updated_at) VALUES (1,'prod_1','active',0,?,?)",
    ).run(NOW, NOW)
    const variant = db.prepare(
      `INSERT INTO product_variants (id, public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES (?, ?, 1, ?, 1, ?, ?)`,
    )
    variant.run(1, "var_1", "SKU-1", NOW, NOW)
    variant.run(2, "var_2", "SKU-2", NOW, NOW)
    const ctx: CatalogCtx = {
      platform: p,
      channel,
      actor: { type: "admin", id: 1, permissions: new Set(["prices:write"]) },
      now: NOW,
      requestId: "req_dup",
      lang: "en",
    }
    return ctx
  }
  const idOf = (publicId: string) =>
    getDb().prepare("SELECT id FROM price_lists WHERE public_id = ?").pluck().get(publicId)

  it("copies settings, targets and every price row with a (copy) name", async () => {
    const ctx = await setup()
    const db = getDb()
    const { publicId: source } = await createPriceList(ctx, {
      name: "x".repeat(200),
      currency: "USD",
      type: "contract",
      priority: 5,
      includesTax: false,
    })
    const sourceId = idOf(source)
    const price = db.prepare(
      `INSERT INTO prices (price_list_id, variant_id, min_qty, amount, compare_at_amount, currency, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'USD', ?, ?)`,
    )
    price.run(sourceId, 1, 1, 900, 1000, NOW, NOW)
    price.run(sourceId, 1, 10, 800, null, NOW, NOW)
    price.run(sourceId, 2, 1, 500, null, NOW, NOW)
    db.prepare(
      "INSERT INTO price_list_targets (price_list_id, customer_group_id, created_at) VALUES (?, 7, ?)",
    ).run(sourceId, NOW)

    const { publicId } = await duplicatePriceList(ctx, { publicId: source })
    const copy = db
      .prepare(
        "SELECT id, name, type, priority, includes_tax, currency, channel_id FROM price_lists WHERE public_id = ?",
      )
      .get(publicId) as Record<string, unknown>
    expect(copy).toMatchObject({ type: "contract", priority: 5, includes_tax: 0, currency: "USD" })
    expect(String(copy.name)).toHaveLength(200)
    expect(String(copy.name).endsWith(" (copy)")).toBe(true)
    const rows = (id: unknown) =>
      db
        .prepare(
          "SELECT variant_id, min_qty, amount, compare_at_amount FROM prices WHERE price_list_id = ? ORDER BY variant_id, min_qty",
        )
        .all(id)
    expect(rows(copy.id)).toEqual(rows(sourceId))
    expect(rows(copy.id)).toHaveLength(3)
    expect(
      db
        .prepare("SELECT customer_group_id FROM price_list_targets WHERE price_list_id = ?")
        .pluck()
        .all(copy.id),
    ).toEqual([7])
    const audit = db
      .prepare("SELECT action, entity_type FROM audit_log WHERE entity_public_id = ?")
      .get(publicId)
    expect(audit).toEqual({ action: "prices:write", entity_type: "price_list" })
  })

  it("refuses a base list and an unknown list", async () => {
    const ctx = await setup()
    const { publicId } = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    await expect(duplicatePriceList(ctx, { publicId })).rejects.toMatchObject({ code: "CONFLICT" })
    await expect(duplicatePriceList(ctx, { publicId: "pl_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})

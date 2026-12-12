import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { loadChannels } from "../../channels"
import { adjustStock, type StockCtx } from "../../stock"
import {
  base,
  eventJob,
  handlerFor,
  NOW,
  notifyCount,
  notifyRecipients,
  one,
  run,
} from "../__testing__/notifyHarness"
import { createNotifyHandlers } from "./index"

function insertAdmin(db: Database.Database, id: string, email: string, status = "active"): number {
  return run(
    db,
    `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
     VALUES (?, 'Admin', ?, ?, ?, ?)`,
    id,
    email,
    status,
    NOW,
    NOW,
  )
}

function insertRole(db: Database.Database, id: string, code: string, permission?: string): number {
  const role = run(
    db,
    `INSERT INTO roles (public_id, code, name, is_system, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?)`,
    id,
    code,
    code,
    NOW,
    NOW,
  )
  if (permission) {
    run(
      db,
      "INSERT INTO role_permissions (role_id, permission, created_at) VALUES (?, ?, ?)",
      role,
      permission,
      NOW,
    )
  }
  return role
}

function assign(
  db: Database.Database,
  admin: number,
  role: number,
  channelId: number | null,
): void {
  run(
    db,
    `INSERT INTO admin_role_assignments (admin_user_id, role_id, channel_id, created_at)
     VALUES (?, ?, ?, ?)`,
    admin,
    role,
    channelId,
    NOW,
  )
}

async function stockCtx(getDb: () => Database.Database) {
  const { db, platform, s } = base(getDb)
  const channel = (await loadChannels(platform)).find((item) => item.id === s.channel)
  if (!channel) throw new Error("channel missing")
  const ctx: StockCtx = {
    platform,
    channel,
    lang: "en",
    actor: { type: "admin", id: 1, permissions: new Set(["stock:write"]) },
    now: NOW,
    requestId: "req_low",
  }
  const productId = one<number>(
    db,
    "SELECT product_id FROM product_variants WHERE id = ?",
    s.variant,
  )
  run(
    db,
    `INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at)
     VALUES (?, 'en', 'Linen shirt', 'linen-shirt', ?, ?)`,
    productId,
    NOW,
    NOW,
  )
  run(
    db,
    `INSERT INTO channel_domains (channel_id, domain, is_primary, created_at, updated_at)
     VALUES (?, 'shop.test', 1, ?, ?)`,
    s.channel,
    NOW,
    NOW,
  )
  const stockEvents = () => one<number>(db, "SELECT count(*) FROM outbox WHERE event = 'stock.low'")
  return { db, platform, s, ctx, stockEvents }
}

describeOnTargets("stock.low notifications", (getDb) => {
  it("notifies stock admins once per crossing and never while below", async () => {
    const { db, platform, s, ctx, stockEvents } = await stockCtx(getDb)

    // Seed level is 10 on hand, 5 reserved (sellable 5 = threshold). Raise then cross down.
    await adjustStock(ctx, { variantPublicId: "var_1", locationPublicId: "loc_1", delta: 5 })
    expect(stockEvents()).toBe(0)
    await adjustStock(ctx, { variantPublicId: "var_1", locationPublicId: "loc_1", delta: -6 })
    expect(stockEvents()).toBe(1)
    // Still below the threshold: no second crossing event.
    await adjustStock(ctx, { variantPublicId: "var_1", locationPublicId: "loc_1", delta: -1 })
    expect(stockEvents()).toBe(1)

    const reader = insertRole(db, "role_stock_read", "Stock reader", "stock:read")
    const writer = insertRole(db, "role_stock_write", "Stock writer", "stock:write")
    const other = insertRole(db, "role_orders", "Orders reader", "orders:read")
    assign(db, insertAdmin(db, "adm_reader", "reader@example.com"), reader, null)
    assign(db, insertAdmin(db, "adm_writer", "writer@example.com"), writer, s.channel)
    assign(db, insertAdmin(db, "adm_off", "off@example.com", "suspended"), writer, null)
    assign(db, insertAdmin(db, "adm_other", "other@example.com"), other, null)

    const handlers = createNotifyHandlers()
    const job = eventJob(db, "stock.low")
    await handlerFor(handlers, "stock.low")(job, { platform, now: NOW })
    await handlerFor(handlers, "stock.low")(job, { platform, now: NOW })

    expect(notifyCount(db, "low_stock_admin")).toBe(2)
    expect(notifyRecipients(db, "low_stock_admin").sort()).toEqual([
      "reader@example.com",
      "writer@example.com",
    ])
    const payload = JSON.parse(
      one<string>(db, "SELECT payload FROM outbox WHERE kind = 'notify' LIMIT 1"),
    ) as { data: { available: string; threshold: string; productName: string; link: string } }
    expect(payload.data.productName).toBe("Linen shirt")
    expect(payload.data.available).toBe("3")
    expect(payload.data.threshold).toBe("5")
    expect(payload.data.link).toBe("https://shop.test/admin/stock")
  })
})

import type Database from "better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { openMigratedDb } from "../testing/sqlite"

let db: Database.Database
beforeEach(() => {
  db = openMigratedDb()
})
afterEach(() => db.close())

describe("migrations", () => {
  it("d1_migrations recorded all files", () => {
    const names = db.prepare("SELECT name FROM d1_migrations ORDER BY id").pluck().all()
    expect(names).toEqual([
      "0000_baseline.sql",
      "0001_settings.sql",
      "0002_channels.sql",
      "0003_admin-auth.sql",
      "0004_security.sql",
      "0005_events.sql",
      "0006_catalog.sql",
      "0007_media.sql",
      "0008_pricing.sql",
      "0009_stock.sql",
      "0010_tax-shipping.sql",
      "0011_customers.sql",
      "0012_promotions.sql",
      "0013_cart.sql",
      "0014_payments.sql",
      "0015_orders.sql",
      "0016_fulfillment.sql",
      "0017_commerce-links.sql",
      "0018_read-model.sql",
      "0019_product-status.sql",
      "0020_agent.sql",
      "0021_agent-undo.sql",
      "0022_apps.sql",
      "0023_themes.sql",
      "0024_password-reset.sql",
      "0025_auth-invites-handoff.sql",
      "0026_superadmin-guard.sql",
    ])
  })
})

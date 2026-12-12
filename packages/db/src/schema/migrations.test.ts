import { copyFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import Database from "better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { applyMigrations, MIGRATIONS_DIR, migrationFiles, openMigratedDb } from "../testing/sqlite"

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
      "0027_media-facet-channels.sql",
      "0028_slug-history.sql",
      "0029_manual-redirects.sql",
      "0030_pages.sql",
      "0031_blog.sql",
      "0032_returns-shipment.sql",
      "0033_notifications.sql",
      "0034_reports-stats.sql",
      "0035_documents.sql",
      "0036_navigation.sql",
      "0037_api-key-expiry.sql",
      "0038_email-bounce.sql",
      "0039_wishlist.sql",
      "0040_reviews.sql",
      "0041_review-reply.sql",
      "0042_abandoned-cart-reminder.sql",
      "0043_back-in-stock.sql",
      "0044_return-rejection-reason.sql",
    ])
  })

  it("0027 attaches existing media, facets and facet values to every channel", () => {
    const dir = mkdtempSync(join(tmpdir(), "om-mig-"))
    const old = new Database(":memory:")
    try {
      for (const f of migrationFiles().filter((f) => f < "0027")) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(dir, f))
      }
      applyMigrations(old, dir)
      old.exec(`INSERT INTO channels (public_id, code, default_currency, currencies, default_lang,
          langs, is_default, created_at, updated_at) VALUES
          ('chn_a000000001', 'a', 'USD', '["USD"]', 'en', '["en"]', 1, 0, 0),
          ('chn_b000000001', 'b', 'USD', '["USD"]', 'en', '["en"]', 0, 0, 0);
        INSERT INTO media (public_id, status, bucket, key, created_at, updated_at)
          VALUES ('med_0000000001', 'ready', 'public', 'k1', 0, 0);
        INSERT INTO facets (code, created_at, updated_at) VALUES ('color', 0, 0);
        INSERT INTO facet_values (facet_id, code, created_at, updated_at) VALUES (1, 'red', 0, 0);`)
      expect(applyMigrations(old)).toEqual([
        "0027_media-facet-channels.sql",
        "0028_slug-history.sql",
        "0029_manual-redirects.sql",
        "0030_pages.sql",
        "0031_blog.sql",
        "0032_returns-shipment.sql",
        "0033_notifications.sql",
        "0034_reports-stats.sql",
        "0035_documents.sql",
        "0036_navigation.sql",
        "0037_api-key-expiry.sql",
        "0038_email-bounce.sql",
        "0039_wishlist.sql",
        "0040_reviews.sql",
        "0041_review-reply.sql",
        "0042_abandoned-cart-reminder.sql",
        "0043_back-in-stock.sql",
        "0044_return-rejection-reason.sql",
      ])
      const pairs = (table: string) =>
        old.prepare(`SELECT channel_id FROM ${table} ORDER BY channel_id`).pluck().all()
      expect(pairs("media_channels")).toEqual([1, 2])
      expect(pairs("facet_channels")).toEqual([1, 2])
      expect(pairs("facet_value_channels")).toEqual([1, 2])
    } finally {
      old.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

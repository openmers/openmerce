import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import type { OutboxJob } from "../../../jobs/types"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { parseProductCsv } from "../../catalog/import/parseCsv"
import { upsertMany } from "../../catalog/import/upsertMany"
import { createProduct } from "../../catalog/products/createProduct"
import type { CatalogCtx } from "../../catalog/products/types"
import { createDefaultChannel, loadChannels } from "../../channels"
import { REPORT_EXPORT_EVENT } from "./events"
import { runReportExport } from "./runExport"

const NOW = Date.UTC(2026, 0, 1, 12)

function run(db: import("better-sqlite3").Database, text: string, ...args: unknown[]): number {
  return Number(db.prepare(text).run(...args).lastInsertRowid)
}

function exportJob(payload: Record<string, unknown>): OutboxJob {
  return {
    id: 1,
    publicId: "evt_products",
    kind: "event",
    topic: REPORT_EXPORT_EVENT,
    payload,
    appInstallationId: null,
    attempts: 0,
  }
}

describeOnTargets("product export", (getDb) => {
  it("round-trips an exported product CSV through the importer unchanged", async () => {
    const db = getDb()
    const platform = sqlitePlatform(db)
    await createDefaultChannel(
      platform,
      { publicId: "chn_main", code: "main", domain: "shop.test" },
      NOW,
    )
    const channel = (await loadChannels(platform))[0]
    if (!channel) throw new Error("no channel")
    run(
      db,
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard', 'S', ?, ?)",
      NOW,
      NOW,
    )
    const facetId = run(
      db,
      "INSERT INTO facets (code, private, created_at, updated_at) VALUES ('color', 0, ?, ?)",
      NOW,
      NOW,
    )
    const valueId = run(
      db,
      "INSERT INTO facet_values (facet_id, code, created_at, updated_at) VALUES (?, 'red', ?, ?)",
      facetId,
      NOW,
      NOW,
    )
    run(
      db,
      "INSERT INTO facet_value_channels (facet_value_id, channel_id, created_at) VALUES (?, ?, ?)",
      valueId,
      channel.id,
      NOW,
    )
    const adminId = run(
      db,
      `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
       VALUES ('adm_owner', 'Owner', 'owner@example.com', 'active', ?, ?)`,
      NOW,
      NOW,
    )
    const ctx: CatalogCtx = {
      platform,
      channel,
      lang: "en",
      actor: { type: "admin", id: adminId, permissions: new Set(["products:read"]) },
      now: NOW,
      requestId: "req_export",
    }
    await createProduct(ctx, {
      status: "active",
      translations: [
        {
          lang: "en",
          name: "Blue mug",
          slug: "blue-mug",
          // A leading dash is formula-guarded on export and must survive the round trip.
          description: "- A mug, with a comma",
          seoTitle: "Blue mug",
          seoDescription: "Blue ceramic mug",
        },
      ],
      variants: [{ sku: "MUG-1", taxCategoryCode: "standard" }],
      facetValues: [{ facetCode: "color", code: "red" }],
    })

    await runReportExport(
      exportJob({ kind: "products", channelId: channel.id, adminUserId: adminId }),
      { platform, now: NOW },
    )
    const [key] = platform.storage.keys()
    if (!key) throw new Error("no export written")
    const object = await platform.storage.get(key)
    if (!object) throw new Error("missing object")
    const csv = await new Response(object.body).text()

    const parsed = parseProductCsv(csv, "en")
    expect(parsed.errors).toEqual([])
    expect(parsed.entries.map((entry) => entry.input.variants[0]?.sku)).toEqual(["MUG-1"])

    const results = await upsertMany(
      ctx,
      parsed.entries.map((entry) => entry.input),
    )
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ ok: true, status: "unchanged" })
  })
})

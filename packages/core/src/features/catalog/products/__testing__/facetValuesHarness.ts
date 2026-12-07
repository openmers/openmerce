import { openTestDb } from "@openmers/test-utils"
import { afterEach } from "vitest"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { createDefaultChannel, loadChannels } from "../../../channels"
import { getProduct } from "../queries/getProduct"
import type { CatalogCtx, FacetValueInput } from "../types"

export const NOW = 1_700_000_000_000

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

export type FacetValuesHarness = Awaited<ReturnType<typeof prepare>>

export async function prepare() {
  const conn = openTestDb()
  closers.push(() => conn.close())
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  conn
    .prepare(
      `INSERT INTO channels
         (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
       VALUES ('chn_second', 'second', 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
    )
    .run(NOW, NOW)
  conn
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard', 'S', ?, ?)",
    )
    .run(NOW, NOW)
  const channels = await loadChannels(p)
  const main = channels.find((channel) => channel.publicId === "chn_main")
  if (!main) throw new Error("no main channel")
  const ctx: CatalogCtx = {
    platform: p,
    channel: main,
    lang: "en",
    actor: { type: "admin", id: 1, permissions: new Set(["products:read", "products:write"]) },
    now: NOW,
    requestId: "req_facet_values",
  }
  const facetId = (code: string) =>
    conn.prepare("SELECT id FROM facets WHERE code = ?").pluck().get(code) as number
  const channelId = (publicId: string) =>
    conn.prepare("SELECT id FROM channels WHERE public_id = ?").pluck().get(publicId) as number
  const addFacet = (code: string) =>
    Number(
      conn
        .prepare("INSERT INTO facets (code, private, created_at, updated_at) VALUES (?, 0, ?, ?)")
        .run(code, NOW, NOW).lastInsertRowid,
    )
  const addFacetValue = (facetCode: string, code: string, channelPublicIds: string[]) => {
    const id = Number(
      conn
        .prepare(
          "INSERT INTO facet_values (facet_id, code, created_at, updated_at) VALUES (?, ?, ?, ?)",
        )
        .run(facetId(facetCode), code, NOW, NOW).lastInsertRowid,
    )
    for (const publicId of channelPublicIds) {
      conn
        .prepare(
          "INSERT INTO facet_value_channels (facet_value_id, channel_id, created_at) VALUES (?, ?, ?)",
        )
        .run(id, channelId(publicId), NOW)
    }
    return id
  }
  const setFacetValueChannels = (facetCode: string, code: string, channelPublicIds: string[]) => {
    const id = conn
      .prepare(
        `SELECT fv.id FROM facet_values fv JOIN facets f ON f.id = fv.facet_id
         WHERE f.code = ? AND fv.code = ?`,
      )
      .pluck()
      .get(facetCode, code) as number
    conn.prepare("DELETE FROM facet_value_channels WHERE facet_value_id = ?").run(id)
    for (const publicId of channelPublicIds) {
      conn
        .prepare(
          "INSERT INTO facet_value_channels (facet_value_id, channel_id, created_at) VALUES (?, ?, ?)",
        )
        .run(id, channelId(publicId), NOW)
    }
  }
  const links = async (publicId: string) => {
    const detail = await getProduct(ctx, publicId)
    return {
      product: detail?.facetValues.map((f) => `${f.facetCode}:${f.code}`) ?? [],
      variant: detail?.variants[0]?.facetValues.map((f) => `${f.facetCode}:${f.code}`) ?? [],
    }
  }
  return { conn, p, ctx, addFacet, addFacetValue, setFacetValueChannels, links }
}

export function productInput(sku = "SKU-1", facetValues?: FacetValueInput[]) {
  return {
    translations: [{ lang: "en", name: "Product", slug: `product-${sku}` }],
    variants: [{ sku, taxCategoryCode: "standard" }],
    ...(facetValues === undefined ? {} : { facetValues }),
  }
}

export function upsertEntry(facetValues?: FacetValueInput[]) {
  return {
    translations: [{ lang: "en", name: "Product", slug: "product-sku-1" }],
    variants: [{ sku: "SKU-1", taxCategoryCode: "standard" }],
    ...(facetValues === undefined ? {} : { facetValues }),
  }
}

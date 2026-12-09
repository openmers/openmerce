import { encodeCrockford } from "@openmers/core"
import type Database from "better-sqlite3"
import { TEST_D1_MAX_PARAMS } from "../d1ParamLimit"

export type SeedProductsInput = {
  /** Existing channel row (`channels.id`) the products are listed in. */
  channelId: number
  count: number
  /** Same `seed` + `count` writes the same rows (names, prices, stock, public ids, skus). */
  seed?: number
}

export type SeedProductsResult = {
  productCount: number
  firstSku: string | null
  lastSku: string | null
}

/** Fixed clock so the same `seed` + `count` is reproducible across fresh databases. */
const SEED_TIMESTAMP = 1_700_000_000_000
const PRICE_MIN = 100
const PRICE_MAX = 100_000
const STOCK_MAX = 500
const ADJECTIVES = ["Aurora", "Cedar", "Cobalt", "Ember", "Fjord", "Ivory", "Lunar", "Nimbus"]
const NOUNS = ["Anchor", "Bottle", "Canvas", "Drift", "Lamp", "Pebble", "Quartz", "Satchel"]

/** Small deterministic PRNG; no dependency. Returns floats in `[0, 1)`. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 10 Crockford characters from the PRNG stream; keeps generated public ids deterministic. */
function randomPublicIdBody(rng: () => number): string {
  const bytes = new Uint8Array(10)
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(rng() * 256)
  return encodeCrockford(bytes)
}

function skuFor(n: number): string {
  return `SEED-${String(n).padStart(5, "0")}`
}

type Row = readonly unknown[]

function insertBatched(
  conn: Database.Database,
  table: string,
  columns: readonly string[],
  rows: readonly Row[],
): void {
  if (rows.length === 0) return
  const perStatement = Math.max(1, Math.floor(TEST_D1_MAX_PARAMS / columns.length))
  const tuple = `(${columns.map(() => "?").join(", ")})`
  const prefix = `INSERT INTO ${table} (${columns.join(", ")})`
  for (let offset = 0; offset < rows.length; offset += perStatement) {
    const chunk = rows.slice(offset, offset + perStatement)
    const params: unknown[] = []
    for (const row of chunk) for (const value of row) params.push(value)
    const values = new Array(chunk.length).fill(tuple).join(", ")
    conn.prepare(`${prefix} VALUES ${values}`).run(...params)
  }
}

function maxId(conn: Database.Database, table: string): number {
  const row = conn.prepare(`SELECT COALESCE(MAX(id),0) AS id FROM ${table}`).get() as
    | { id: number }
    | undefined
  return Number(row?.id ?? 0)
}

type ChannelRow = { currency: string; lang: string; priceListId: number | null }

function readChannel(conn: Database.Database, channelId: number): ChannelRow {
  const row = conn
    .prepare(
      `SELECT default_currency AS currency, default_lang AS lang,
              default_price_list_id AS priceListId FROM channels WHERE id = ?`,
    )
    .get(channelId) as ChannelRow | undefined
  if (!row) throw new Error(`channels row not found: ${channelId}`)
  return row
}

/** Prices need a price list; the first base list is the channel default. */
function ensurePriceList(
  conn: Database.Database,
  channelId: number,
  defaultPriceListId: number | null,
  defaultCurrency: string,
): { id: number; currency: string } {
  const lookup = defaultPriceListId
    ? "SELECT id, currency FROM price_lists WHERE id = ?"
    : `SELECT id, currency FROM price_lists
        WHERE channel_id = ? AND type = 'base' ORDER BY priority, id LIMIT 1`
  const list = conn.prepare(lookup).get(defaultPriceListId ?? channelId) as
    | { id: number; currency: string }
    | undefined
  if (list) return { id: Number(list.id), currency: list.currency }

  const publicId = `pl_${randomPublicIdBody(mulberry32(channelId * 2654435761))}`
  const id = Number(
    conn
      .prepare(
        `INSERT INTO price_lists
           (public_id, name, channel_id, currency, type, priority, includes_tax, status,
            created_at, updated_at)
         VALUES (?, 'Seed price list', ?, ?, 'base', 0, 0, 'active', ?, ?)`,
      )
      .run(publicId, channelId, defaultCurrency, SEED_TIMESTAMP, SEED_TIMESTAMP).lastInsertRowid,
  )
  conn.prepare("UPDATE channels SET default_price_list_id = ? WHERE id = ?").run(id, channelId)
  return { id, currency: defaultCurrency }
}

/** Stock is written against the channel's stock location; create one when the channel has none. */
function ensureStockLocation(conn: Database.Database, channelId: number): number {
  const linked = conn
    .prepare(
      `SELECT location_id AS id FROM channel_stock_locations
        WHERE channel_id = ? ORDER BY priority, location_id LIMIT 1`,
    )
    .get(channelId) as { id: number } | undefined
  if (linked) return Number(linked.id)

  const publicId = `loc_${randomPublicIdBody(mulberry32(channelId * 40503 + 7))}`
  const locationId = Number(
    conn
      .prepare(
        `INSERT INTO stock_locations (public_id, name, country_code, created_at, updated_at)
         VALUES (?, 'Seed warehouse', 'US', ?, ?)`,
      )
      .run(publicId, SEED_TIMESTAMP, SEED_TIMESTAMP).lastInsertRowid,
  )
  conn
    .prepare(
      `INSERT INTO channel_stock_locations (channel_id, location_id, priority, created_at, updated_at)
       VALUES (?, ?, 0, ?, ?)`,
    )
    .run(channelId, locationId, SEED_TIMESTAMP, SEED_TIMESTAMP)
  return locationId
}

/** Variants require a tax category; reuse `standard` or insert it once. */
function ensureTaxCategory(conn: Database.Database): number {
  const row = conn.prepare("SELECT id FROM tax_categories WHERE code = 'standard'").get() as
    | { id: number }
    | undefined
  if (row) return Number(row.id)
  const insert = `INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard', 'Standard', ?, ?)`
  return Number(conn.prepare(insert).run(SEED_TIMESTAMP, SEED_TIMESTAMP).lastInsertRowid)
}

export function seedProducts(
  conn: Database.Database,
  input: SeedProductsInput,
): SeedProductsResult {
  const { channelId, count } = input
  if (!Number.isInteger(channelId)) throw new RangeError(`bad channelId: ${channelId}`)
  if (!Number.isInteger(count) || count < 0) throw new RangeError(`bad count: ${count}`)
  const seed = input.seed ?? 0
  const now = SEED_TIMESTAMP

  const channel = readChannel(conn, channelId)
  const priceList = ensurePriceList(conn, channelId, channel.priceListId, channel.currency)
  const locationId = ensureStockLocation(conn, channelId)
  const taxCategoryId = ensureTaxCategory(conn)

  const products: Row[] = []
  const translations: Row[] = []
  const variants: Row[] = []
  const prices: Row[] = []
  const stockLevels: Row[] = []
  const productChannels: Row[] = []
  const variantChannels: Row[] = []

  const rng = mulberry32(seed)
  const productBaseId = maxId(conn, "products")
  const variantBaseId = maxId(conn, "product_variants")
  const translationBaseId = maxId(conn, "product_translations")

  for (let i = 0; i < count; i += 1) {
    const n = i + 1
    const adjective = ADJECTIVES[Math.floor(rng() * ADJECTIVES.length)] ?? ADJECTIVES[0]
    const noun = NOUNS[Math.floor(rng() * NOUNS.length)] ?? NOUNS[0]
    const name = `${adjective} ${noun} ${n}`
    const amount = PRICE_MIN + Math.floor(rng() * (PRICE_MAX - PRICE_MIN + 1))
    const onHand = Math.floor(rng() * (STOCK_MAX + 1))
    const productPublicId = `prod_${randomPublicIdBody(rng)}`
    const variantPublicId = `var_${randomPublicIdBody(rng)}`

    const productId = productBaseId + n
    const variantId = variantBaseId + n
    const translationId = translationBaseId + n
    const sku = skuFor(n)
    const slug = `seed-${seed}-${String(n).padStart(5, "0")}`

    products.push([productId, productPublicId, "active", now, now])
    translations.push([translationId, productId, channel.lang, name, slug, now, now])
    variants.push([variantId, variantPublicId, productId, sku, taxCategoryId, now, now])
    prices.push([priceList.id, variantId, 1, amount, priceList.currency, now, now])
    stockLevels.push([variantId, locationId, onHand, now, now])
    productChannels.push([productId, channelId, now])
    variantChannels.push([variantId, channelId, now])
  }

  const inserts: [string, readonly string[], Row[]][] = [
    ["products", ["id", "public_id", "status", "created_at", "updated_at"], products],
    [
      "product_translations",
      ["id", "product_id", "lang", "name", "slug", "created_at", "updated_at"],
      translations,
    ],
    [
      "product_variants",
      ["id", "public_id", "product_id", "sku", "tax_category_id", "created_at", "updated_at"],
      variants,
    ],
    [
      "prices",
      ["price_list_id", "variant_id", "min_qty", "amount", "currency", "created_at", "updated_at"],
      prices,
    ],
    [
      "stock_levels",
      ["variant_id", "location_id", "on_hand", "created_at", "updated_at"],
      stockLevels,
    ],
    ["product_channels", ["product_id", "channel_id", "created_at"], productChannels],
    ["variant_channels", ["variant_id", "channel_id", "created_at"], variantChannels],
  ]
  for (const [table, columns, rows] of inserts) insertBatched(conn, table, columns, rows)

  const firstSku = count === 0 ? null : skuFor(1)
  const lastSku = count === 0 ? null : skuFor(count)
  return { productCount: count, firstSku, lastSku }
}

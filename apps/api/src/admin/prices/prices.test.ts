import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import {
  cookieOf,
  HOST,
  harness,
  NOW,
  OWNER,
  pair,
  setupAndLogin,
} from "../products/__testing__/harness"

const setupCatalog = async (h: Awaited<ReturnType<typeof harness>>) => {
  h.setup()
  const conn = h.sqlite.write
  const channelId = conn
    .prepare("SELECT id FROM channels WHERE public_id = 'chn_main'")
    .pluck()
    .get() as number
  conn
    .prepare(
      "INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax, created_at, updated_at) VALUES ('pl_base','Base',?,?, 'base',0,1,?,?)",
    )
    .run(channelId, "USD", NOW, NOW)
  const listId = conn
    .prepare("SELECT id FROM price_lists WHERE public_id = 'pl_base'")
    .pluck()
    .get() as number
  conn.prepare("UPDATE channels SET default_price_list_id = ? WHERE id = ?").run(listId, channelId)
  const taxId = conn
    .prepare("SELECT id FROM tax_categories WHERE code = 'standard'")
    .pluck()
    .get() as number
  const insertProduct = (publicId: string) => {
    conn
      .prepare(
        "INSERT INTO products (public_id, status, version, created_at, updated_at) VALUES (?, 'active', 0, ?, ?)",
      )
      .run(publicId, NOW, NOW)
    return conn
      .prepare("SELECT id FROM products WHERE public_id = ?")
      .pluck()
      .get(publicId) as number
  }
  const insertVariant = (publicId: string, productId: number, sku: string) => {
    conn
      .prepare(
        "INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at) VALUES (?,?,?,?,?,?)",
      )
      .run(publicId, productId, sku, taxId, NOW, NOW)
    return conn
      .prepare("SELECT id FROM product_variants WHERE public_id = ?")
      .pluck()
      .get(publicId) as number
  }
  const link = (productId: number) =>
    conn
      .prepare("INSERT INTO product_channels (product_id, channel_id, created_at) VALUES (?,?,?)")
      .run(productId, channelId, NOW)

  const pricedProduct = insertProduct("prod_priced")
  link(pricedProduct)
  const pricedVariant = insertVariant("vrn_priced", pricedProduct, "SKU-PRICED")
  conn
    .prepare(
      "INSERT INTO prices (price_list_id, variant_id, min_qty, amount, currency, created_at, updated_at) VALUES (?,?,1,1000,'USD',?,?)",
    )
    .run(listId, pricedVariant, NOW, NOW)
  const unpricedProduct = insertProduct("prod_unpriced")
  link(unpricedProduct)
  insertVariant("vrn_unpriced", unpricedProduct, "SKU-UNPRICED")
  return { conn, channelId }
}

describe("admin prices noPrice endpoint", () => {
  it("requires a session and the prices:read permission", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    await setupCatalog(h)
    const anonymous = rpcTestClient(h.app, HOST).admin.prices
    expect((await anonymous.noPrice.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_noprice",
      name: "No price",
      email: "noprice@example.com",
      password: "noprice-parola-1",
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "noprice@example.com",
      password: "noprice-parola-1",
    })
    const prices = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.prices
    expect((await prices.noPrice.$post({ json: {} })).status).toBe(403)
  })

  it("lists the channel's unpriced variants only", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const { conn, channelId } = await setupCatalog(h)
    // A variant of another channel: linked only to a second channel.
    conn
      .prepare(
        "INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs, timezone, is_default, settings, settings_version, created_at, updated_at) VALUES ('chn_other','other','USD','[\"USD\"]','en','[\"en\"]','UTC',0,'{}',0,?,?)",
      )
      .run(NOW, NOW)
    const otherChannelId = conn
      .prepare("SELECT id FROM channels WHERE public_id = 'chn_other'")
      .pluck()
      .get() as number
    conn
      .prepare(
        "INSERT INTO products (public_id, status, version, created_at, updated_at) VALUES ('prod_other','active',0,?,?)",
      )
      .run(NOW, NOW)
    const otherProduct = conn
      .prepare("SELECT id FROM products WHERE public_id = 'prod_other'")
      .pluck()
      .get() as number
    conn
      .prepare(
        "INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at) VALUES ('vrn_other',?,'SKU-OTHER',(SELECT id FROM tax_categories WHERE code='standard'),?,?)",
      )
      .run(otherProduct, NOW, NOW)
    conn
      .prepare("INSERT INTO product_channels (product_id, channel_id, created_at) VALUES (?,?,?)")
      .run(otherProduct, otherChannelId, NOW)

    const prices = rpcTestClient(h.app, HOST, cookie).admin.prices
    const res = await prices.noPrice.$post({ json: { limit: 10 } })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      items: [
        {
          variantPublicId: "vrn_unpriced",
          sku: "SKU-UNPRICED",
          productPublicId: "prod_unpriced",
        },
      ],
      nextCursor: null,
    })
    expect(channelId).toBeGreaterThan(0)
  })
})

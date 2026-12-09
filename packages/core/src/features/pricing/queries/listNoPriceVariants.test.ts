import { assertNoFullScan, describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel, insertChannel, loadChannels } from "../../channels"
import { createPriceList } from "../priceLists/createPriceList"
import { listNoPriceVariants, listNoPriceVariantsQuery } from "./listNoPriceVariants"

const NOW = 1_700_000_000_000

describeOnTargets("listNoPriceVariants", (getDb) => {
  const seed = async () => {
    const conn = getDb()
    const p = sqlitePlatform(conn)
    await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
    await insertChannel(
      p,
      {
        publicId: "chn_other",
        code: "other",
        defaultCurrency: "USD",
        currencies: ["USD"],
        defaultLang: "en",
        langs: ["en"],
      },
      NOW,
    )
    conn
      .prepare(
        "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard','Standard',?,?)",
      )
      .run(NOW, NOW)
    const taxId = conn
      .prepare("SELECT id FROM tax_categories WHERE code = 'standard'")
      .pluck()
      .get() as number
    const channel = (await loadChannels(p)).find((c) => c.publicId === "chn_main")
    if (!channel) throw new Error("main channel missing")
    const otherChannel = (await loadChannels(p)).find((c) => c.publicId === "chn_other")
    if (!otherChannel) throw new Error("other channel missing")
    const ctx = {
      platform: p,
      channel,
      actor: {
        type: "admin" as const,
        id: 1,
        permissions: new Set(["prices:write", "prices:read"]),
      },
      now: NOW,
      requestId: "req_np",
      lang: "en",
    }
    return { conn, p, ctx, channel, otherChannel, taxId }
  }

  const product = (
    conn: ReturnType<typeof getDb>,
    publicId: string,
    extra: { status?: string; deletedAt?: number | null } = {},
  ) => {
    conn
      .prepare(
        "INSERT INTO products (public_id, status, version, deleted_at, created_at, updated_at) VALUES (?,?,0,?,?,?)",
      )
      .run(publicId, extra.status ?? "active", extra.deletedAt ?? null, NOW, NOW)
    return conn
      .prepare("SELECT id FROM products WHERE public_id = ?")
      .pluck()
      .get(publicId) as number
  }

  const variant = (
    conn: ReturnType<typeof getDb>,
    publicId: string,
    productId: number,
    sku: string,
    taxId: number,
    deletedAt: number | null = null,
  ) => {
    conn
      .prepare(
        "INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, deleted_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
      )
      .run(publicId, productId, sku, taxId, deletedAt, NOW, NOW)
    return conn
      .prepare("SELECT id FROM product_variants WHERE public_id = ?")
      .pluck()
      .get(publicId) as number
  }

  const link = (conn: ReturnType<typeof getDb>, productId: number, channelId: number): void => {
    conn
      .prepare("INSERT INTO product_channels (product_id, channel_id, created_at) VALUES (?,?,?)")
      .run(productId, channelId, NOW)
  }

  const baseListId = (conn: ReturnType<typeof getDb>, publicId: string) =>
    conn.prepare("SELECT id FROM price_lists WHERE public_id = ?").pluck().get(publicId) as number

  const price = (conn: ReturnType<typeof getDb>, listId: number, variantId: number) => {
    conn
      .prepare(
        "INSERT INTO prices (price_list_id, variant_id, min_qty, amount, currency, created_at, updated_at) VALUES (?,?,1,1000,'USD',?,?)",
      )
      .run(listId, variantId, NOW, NOW)
  }

  it("includes unpriced variants and excludes priced, deleted, draft and other-channel ones", async () => {
    const { conn, p, ctx, channel, otherChannel, taxId } = await seed()
    const list = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    const listId = baseListId(conn, list.publicId)

    const pricedProduct = product(conn, "prod_priced")
    link(conn, pricedProduct, channel.id)
    price(conn, listId, variant(conn, "vrn_priced", pricedProduct, "SKU-PRICED", taxId))
    const unpricedProduct = product(conn, "prod_unpriced")
    link(conn, unpricedProduct, channel.id)
    variant(conn, "vrn_unpriced", unpricedProduct, "SKU-UNPRICED", taxId)
    const draftProduct = product(conn, "prod_draft", { status: "draft" })
    link(conn, draftProduct, channel.id)
    variant(conn, "vrn_draft", draftProduct, "SKU-DRAFT", taxId)
    const deletedProduct = product(conn, "prod_deleted", { deletedAt: NOW })
    link(conn, deletedProduct, channel.id)
    variant(conn, "vrn_deleted_product", deletedProduct, "SKU-DEL-P", taxId)
    const deletedVariantProduct = product(conn, "prod_delvariant")
    link(conn, deletedVariantProduct, channel.id)
    variant(conn, "vrn_deleted", deletedVariantProduct, "SKU-DEL-V", taxId, NOW)
    const foreignProduct = product(conn, "prod_foreign")
    link(conn, foreignProduct, otherChannel.id)
    variant(conn, "vrn_foreign", foreignProduct, "SKU-FOREIGN", taxId)

    const page = await listNoPriceVariants(ctx)
    expect(page).toEqual({
      items: [
        { variantPublicId: "vrn_unpriced", sku: "SKU-UNPRICED", productPublicId: "prod_unpriced" },
      ],
      nextCursor: null,
    })
    assertNoFullScan(getDb(), listNoPriceVariantsQuery(p.db, channel.id, listId).toSQL())
    assertNoFullScan(getDb(), listNoPriceVariantsQuery(p.db, channel.id, null).toSQL())
  })

  it("pages with a keyset cursor on the variant id", async () => {
    const { conn, p, ctx, channel, taxId } = await seed()
    await createPriceList(ctx, { name: "Base", currency: "USD", type: "base", includesTax: true })
    const productId = product(conn, "prod_many")
    link(conn, productId, channel.id)
    for (const sku of ["A", "B", "C"]) variant(conn, `vrn_${sku}`, productId, `SKU-${sku}`, taxId)

    const first = await listNoPriceVariants(ctx, { limit: 2 })
    expect(first.items.map((item) => item.sku)).toEqual(["SKU-A", "SKU-B"])
    expect(first.nextCursor).not.toBeNull()
    const second = await listNoPriceVariants(ctx, { limit: 2, cursor: first.nextCursor ?? "" })
    expect(second.items.map((item) => item.sku)).toEqual(["SKU-C"])
    expect(second.nextCursor).toBeNull()
    assertNoFullScan(
      getDb(),
      listNoPriceVariantsQuery(p.db, channel.id, null, {
        cursor: first.nextCursor ?? "",
      }).toSQL(),
    )
  })

  it("returns every active variant when the channel has no default list", async () => {
    const { conn, p, ctx, channel, taxId } = await seed()
    const sale = await createPriceList(ctx, {
      name: "Sale",
      currency: "USD",
      type: "sale",
      includesTax: true,
    })
    const pricedProduct = product(conn, "prod_nolist")
    link(conn, pricedProduct, channel.id)
    const pricedId = variant(conn, "vrn_nolist", pricedProduct, "SKU-NOLIST", taxId)
    price(conn, baseListId(conn, sale.publicId), pricedId)
    expect(conn.prepare("SELECT default_price_list_id FROM channels").pluck().get()).toBeNull()

    const page = await listNoPriceVariants(ctx)
    expect(page.items).toEqual([
      { variantPublicId: "vrn_nolist", sku: "SKU-NOLIST", productPublicId: "prod_nolist" },
    ])
    expect(p).toBeDefined()
  })

  it("rejects a malformed cursor", async () => {
    const { ctx } = await seed()
    await expect(listNoPriceVariants(ctx, { cursor: "abc" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })
})

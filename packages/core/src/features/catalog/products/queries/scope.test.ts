import { products } from "@openmers/db"
import { openTestDb } from "@openmers/test-utils"
import { count } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { compilePolicy, withScope } from "../../../auth"
import { createDefaultChannel, loadChannels } from "../../../channels"
import { createProduct } from "../createProduct"
import type { CatalogCtx } from "../types"
import { getProduct } from "./getProduct"
import { listProducts } from "./listProducts"

const NOW = 1_700_000_000_000

async function prepare() {
  const conn = openTestDb()
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  conn
    .prepare(
      `INSERT INTO channels
         (id, public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
       VALUES (2, 'chn_secondary01', 'secondary', 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
    )
    .run(NOW, NOW)
  conn
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard', 'S', ?, ?)",
    )
    .run(NOW, NOW)
  const channel = (await loadChannels(p))[0]
  if (!channel) throw new Error("no default channel")
  const ctx: CatalogCtx = {
    platform: p,
    channel,
    lang: "en",
    actor: { type: "admin", id: 1, permissions: new Set(["products:read"]) },
    now: NOW,
    requestId: "req_scope",
  }
  const create = (slug: string) =>
    createProduct(ctx, {
      translations: [{ lang: "en", name: slug, slug }],
      variants: [{ sku: `SKU-${slug}`, taxCategoryCode: "standard" }],
    })
  const assignChannel = (publicId: string) =>
    conn
      .prepare(
        `INSERT INTO product_channels (product_id, channel_id, created_at)
         VALUES ((SELECT id FROM products WHERE public_id = ?), 2, ?)`,
      )
      .run(publicId, NOW)
  return { conn, p, ctx, create, assignChannel }
}

/** The scope an admin whose only policy is `{ channel: 2 }` receives. */
const channelTwo = () => compilePolicy("products", { channel: 2 })

describe("product query scopes", () => {
  it("a channel policy filters the list, the detail and cursor pages; no policy sees all", async () => {
    const { ctx, create, assignChannel } = await prepare()
    const a = await create("alpha")
    const b = await create("bravo")
    const c = await create("charlie")
    assignChannel(a.publicId)
    assignChannel(c.publicId)

    const unscoped = await listProducts(ctx, { limit: 100 })
    expect(unscoped.items).toHaveLength(3)

    const scope = channelTwo()
    const first = await listProducts(ctx, { limit: 1, scope })
    expect(first.items).toHaveLength(1)
    expect(first.items[0]?.publicId).not.toBe(b.publicId)
    expect(first.nextCursor).not.toBeNull()
    const second = await listProducts(ctx, {
      limit: 1,
      cursor: first.nextCursor ?? undefined,
      scope,
    })
    expect(second.items).toHaveLength(1)
    expect([...first.items, ...second.items].map((p) => p.publicId)).not.toContain(b.publicId)
    expect(second.nextCursor).toBeNull()

    expect(await getProduct(ctx, b.publicId, scope)).toBeNull()
    expect((await getProduct(ctx, a.publicId, scope))?.publicId).toBe(a.publicId)
  })

  it("counts built on the scope do not include out-of-scope rows", async () => {
    const { p, create, assignChannel } = await prepare()
    const a = await create("alpha")
    await create("bravo")
    assignChannel(a.publicId)

    const scoped = withScope(channelTwo(), { table: products })
    const [row] = await p.db.select({ total: count() }).from(products).where(scoped.where)
    expect(row?.total).toBe(1)

    const [all] = await p.db.select({ total: count() }).from(products)
    expect(all?.total).toBe(2)
  })
})

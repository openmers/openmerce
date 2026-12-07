import {
  createChannelRegistry,
  createDefaultChannel,
  createProduct,
  loadCartData,
  loadChannels,
  reindexProduct,
  updateProduct,
} from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
const HOST = "shop.test"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  // Count raw preparations per connection: catalog reads go through the read session's `$client`,
  // cart reads through the write connection (`platform.batch`).
  const prepared = { read: 0, write: 0 }
  const countPrepare = (conn: typeof sqlite.read, key: keyof typeof prepared) => {
    const prepare = conn.prepare.bind(conn)
    conn.prepare = ((sql: string) => {
      prepared[key] += 1
      return prepare(sql)
    }) as typeof conn.prepare
  }
  countPrepare(sqlite.read, "read")
  countPrepare(sqlite.write, "write")
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(
    platform,
    { publicId: "chn_0000000001", code: "main", domain: HOST },
    NOW,
  )
  const [channel] = await loadChannels(platform)
  if (!channel) throw new Error("no default channel")
  sqlite.write
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    )
    .run(NOW, NOW)
  const ctx = {
    platform,
    channel,
    lang: "en",
    actor: { type: "admin" as const, id: 1, permissions: new Set(["products:write"]) },
    now: NOW,
    requestId: "req_seed",
  }
  const product = await createProduct(ctx, {
    status: "active",
    translations: [{ lang: "en", name: "Desk Lamp", slug: "desk-lamp" }],
    variants: [{ sku: "LAMP-1", taxCategoryCode: "std" }],
  })
  /** Admin status change followed by the reindex job the outbox would run. */
  const setStatus = async (status: "draft" | "active" | "archived", version: number) => {
    await updateProduct(ctx, { publicId: product.publicId, version, patch: { status } })
    await reindexProduct(platform, product.publicId)
  }
  await reindexProduct(platform, product.publicId)

  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: "x".repeat(40) })
  const call = async (path: string, input: unknown) => {
    const res = await app.request(`http://${HOST}/rpc/shop/catalog/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json: input }),
    })
    // biome-ignore lint/suspicious/noExplicitAny: test reads nested response fields loosely
    return { status: res.status, json: ((await res.json()) as { json: any }).json }
  }
  const get = (path: string, headers: Record<string, string> = {}) =>
    app.request(`http://${HOST}/api/catalog/${path}`, { headers })
  return {
    app,
    call,
    get,
    setStatus,
    product: product.publicId,
    platform,
    prepared,
    sqlite,
    channel,
  }
}

describe("shop catalog", () => {
  it("list, search and product page read the read model; unknown slug 404", async () => {
    const h = await harness()
    const list = await h.call("list", {})
    expect(list.status).toBe(200)
    expect(list.json.items).toEqual([
      expect.objectContaining({ product: h.product, slug: "desk-lamp", stockBucket: "out" }),
    ])
    expect(JSON.stringify(list.json)).not.toMatch(/"(variant_)?id":\d/)

    const found = await h.call("search", { q: "lam" })
    expect(found.json.items.map((i: { product: string }) => i.product)).toEqual([h.product])

    const page = await h.call("product", { slug: "desk-lamp" })
    expect(page.status).toBe(200)
    expect(page.json.product).toMatchObject({ product: h.product, name: "Desk Lamp" })
    expect((await h.call("product", { slug: "nope" })).status).toBe(404)
    expect((await h.call("list", { cursor: "garbage" })).status).toBe(400)
  })

  it("facet values reach the read model only in channels where value and facet are attached", async () => {
    const h = await harness()
    const run = (sql: string, ...args: unknown[]) => h.sqlite.write.prepare(sql).run(...args)
    run("INSERT INTO facets (id, code, created_at, updated_at) VALUES (1, 'color', 0, 0)")
    run(
      "INSERT INTO facet_values (id, facet_id, code, created_at, updated_at) VALUES (1, 1, 'red', 0, 0)",
    )
    run(
      `INSERT INTO product_facet_values (product_id, facet_value_id, created_at)
       VALUES ((SELECT id FROM products WHERE public_id = ?), 1, 0)`,
      h.product,
    )
    const read = async () => {
      await reindexProduct(h.platform, h.product)
      const counts = (await h.call("facets", {})).json.items as { facet: string; value: string }[]
      const page = (await h.call("product", { slug: "desk-lamp" })).json.product
      return { counts: counts.map((c) => `${c.facet}:${c.value}`), page: page.facets.length }
    }
    expect(await read()).toEqual({ counts: [], page: 0 })
    run(
      "INSERT INTO facet_value_channels (facet_value_id, channel_id, created_at) VALUES (1, ?, 0)",
      h.channel.id,
    )
    expect(await read()).toEqual({ counts: [], page: 0 })
    run(
      "INSERT INTO facet_channels (facet_id, channel_id, created_at) VALUES (1, ?, 0)",
      h.channel.id,
    )
    expect(await read()).toEqual({ counts: ["color:red"], page: 1 })
  })

  it("draft and archived products are hidden from list, search and product page", async () => {
    const h = await harness()
    const hidden = async () => {
      expect((await h.call("list", {})).json.items).toEqual([])
      expect((await h.call("search", { q: "lam" })).json.items).toEqual([])
      expect((await h.call("product", { slug: "desk-lamp" })).status).toBe(404)
    }
    await h.setStatus("draft", 0)
    await hidden()
    await h.setStatus("active", 1)
    expect((await h.call("product", { slug: "desk-lamp" })).status).toBe(200)
    await h.setStatus("archived", 2)
    await hidden()
  })

  it("catalog endpoints run on the read session while a cart read stays on the write connection", async () => {
    const h = await harness()
    // First request loads the in-memory channel table from the write connection; not a catalog read.
    expect((await h.call("list", {})).status).toBe(200)
    const calls: [string, unknown][] = [
      ["list", {}],
      ["facets", {}],
      ["search", { q: "lam" }],
      ["product", { slug: "desk-lamp" }],
    ]
    for (const [path, input] of calls) {
      h.prepared.read = 0
      h.prepared.write = 0
      expect((await h.call(path, input)).status, path).toBe(200)
      expect(h.prepared.read, path).toBeGreaterThan(0)
      expect(h.prepared.write, path).toBe(0)
    }

    h.prepared.read = 0
    h.prepared.write = 0
    expect(await loadCartData(h.platform, { cartPublicId: "cart_missing" })).toBeNull()
    expect(h.prepared.write).toBeGreaterThan(0)
    expect(h.prepared.read).toBe(0)
  })

  it("GET /api/catalog/list is public and tagged with every returned product", async () => {
    const h = await harness()
    const res = await h.get("list?limit=2")

    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=300")
    expect(res.headers.get("cache-tag")).toContain(`product:${h.product}`)
    const body = (await res.json()) as { items: { product: string }[] }
    expect(body.items.map((item) => item.product)).toEqual([h.product])

    const search = await h.get("search?q=lam&limit=2")
    expect(search.status).toBe(200)
    expect(search.headers.get("cache-tag")).toContain(`product:${h.product}`)

    const page = await h.get("product?slug=desk-lamp")
    expect(page.status).toBe(200)
    expect(page.headers.get("cache-tag")).toContain(`product:${h.product}`)

    const facets = await h.get("facets?facets[]=color:red")
    expect(facets.status).toBe(200)
  })

  it("a session-bearing GET stays private even on an allow-listed catalog route", async () => {
    const h = await harness()
    const res = await h.get("list?limit=2", { cookie: "om_s=test-session" })

    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("private, no-store")
    expect(res.headers.get("cache-tag")).toBeNull()
  })

  it("GET /rpc/shop/catalog/list stays rejected", async () => {
    const h = await harness()
    const res = await h.app.request(`http://${HOST}/rpc/shop/catalog/list`)
    expect(res.status).toBeGreaterThanOrEqual(400)
  })
})

import { createProduct, reindexProduct } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { harness } from "./catalogHarness"

const NOW = 1_700_000_000_000

type Harness = Awaited<ReturnType<typeof harness>>

/** Active product seeded into the read model at an explicit creation time. */
async function addProduct(h: Harness, name: string, slug: string, sku: string, createdAt: number) {
  const ctx = {
    platform: h.platform,
    channel: h.channel,
    actor: { type: "admin" as const, id: 1, permissions: new Set(["products:write"]) },
    now: createdAt,
    requestId: "req_search",
    lang: "en",
  }
  const created = await createProduct(ctx, {
    status: "active",
    translations: [{ lang: "en", name, slug }],
    variants: [{ sku, taxCategoryCode: "std" }],
  })
  await reindexProduct(h.platform, created.publicId)
  return created.publicId
}

/** Two public facet values in the channel: `color:red` for the first product, `color:blue` for the second. */
function seedColorFacets(h: Harness, redProduct: string, blueProduct: string) {
  const run = (sql: string, ...args: unknown[]) => h.sqlite.write.prepare(sql).run(...args)
  run("INSERT INTO facets (id, code, created_at, updated_at) VALUES (1, 'color', 0, 0)")
  run(
    `INSERT INTO facet_values (id, facet_id, code, created_at, updated_at) VALUES
       (1, 1, 'red', 0, 0), (2, 1, 'blue', 0, 0)`,
  )
  run(
    `INSERT INTO product_facet_values (product_id, facet_value_id, created_at) VALUES
       ((SELECT id FROM products WHERE public_id = ?), 1, 0),
       ((SELECT id FROM products WHERE public_id = ?), 2, 0)`,
    redProduct,
    blueProduct,
  )
  run(
    `INSERT INTO facet_value_channels (facet_value_id, channel_id, created_at) VALUES
       (1, ?, 0), (2, ?, 0)`,
    h.channel.id,
    h.channel.id,
  )
  run(
    "INSERT INTO facet_channels (facet_id, channel_id, created_at) VALUES (1, ?, 0)",
    h.channel.id,
  )
}

/** Harness product (Desk Lamp, red) plus a newer Floor Lamp (blue). */
async function seedTwoProducts() {
  const h = await harness()
  const floor = await addProduct(h, "Floor Lamp", "floor-lamp", "LAMP-2", NOW + 1_000)
  seedColorFacets(h, h.product, floor)
  await reindexProduct(h.platform, h.product)
  await reindexProduct(h.platform, floor)
  return { h, floor }
}

describe("shop catalog search facets and sort", () => {
  it("removes hits that do not match a facet filter", async () => {
    const { h, floor } = await seedTwoProducts()

    const all = await h.call("search", { q: "lamp" })
    expect(all.status).toBe(200)
    expect(all.json.items).toHaveLength(2)

    const red = await h.call("search", { q: "lamp", facets: ["color:red"] })
    expect(red.status).toBe(200)
    expect(red.json.items.map((item: { product: string }) => item.product)).toEqual([h.product])

    const blue = await h.call("search", { q: "lamp", facets: ["color:blue"] })
    expect(blue.json.items.map((item: { product: string }) => item.product)).toEqual([floor])

    // An unknown value is a valid filter with no hits, not an error.
    const none = await h.call("search", { q: "lamp", facets: ["color:green"] })
    expect(none.status).toBe(200)
    expect(none.json.items).toEqual([])
  })

  it("computes facet counts for the search hits", async () => {
    const { h } = await seedTwoProducts()

    const counts = await h.call("facets", { q: "lamp" })
    expect(counts.status).toBe(200)
    expect(counts.json.items).toEqual(
      expect.arrayContaining([
        { facet: "color", value: "red", count: 1 },
        { facet: "color", value: "blue", count: 1 },
      ]),
    )

    // Counts follow the selected filters, like the collection page.
    const narrowed = await h.call("facets", { q: "lamp", facets: ["color:red"] })
    expect(narrowed.json.items).toEqual([{ facet: "color", value: "red", count: 1 }])

    const miss = await h.call("facets", { q: "lamp", facets: ["color:green"] })
    expect(miss.json.items).toEqual([])
  })

  it("orders by a named sort and keeps keyset pagination correct", async () => {
    const { h } = await seedTwoProducts()

    const byName = await h.call("search", { q: "lamp", sort: "name" })
    expect(byName.json.items.map((item: { slug: string }) => item.slug)).toEqual([
      "desk-lamp",
      "floor-lamp",
    ])

    // Newest first: the Floor Lamp was created later, so the order flips.
    const newest = await h.call("search", { q: "lamp", sort: "newest" })
    expect(newest.json.items.map((item: { slug: string }) => item.slug)).toEqual([
      "floor-lamp",
      "desk-lamp",
    ])

    const first = await h.call("search", { q: "lamp", sort: "name", limit: 1 })
    expect(first.json.items.map((item: { slug: string }) => item.slug)).toEqual(["desk-lamp"])
    expect(first.json.nextCursor).toEqual(expect.any(String))

    const second = await h.call("search", {
      q: "lamp",
      sort: "name",
      limit: 1,
      cursor: first.json.nextCursor,
    })
    expect(second.json.items.map((item: { slug: string }) => item.slug)).toEqual(["floor-lamp"])
    expect(second.json.nextCursor).toBeNull()
  })

  it("keeps relevance paging as the default order", async () => {
    const { h } = await seedTwoProducts()

    const first = await h.call("search", { q: "lamp", limit: 1 })
    expect(first.json.items).toHaveLength(1)
    expect(first.json.nextCursor).toEqual(expect.any(String))

    const second = await h.call("search", {
      q: "lamp",
      limit: 1,
      cursor: first.json.nextCursor,
    })
    expect(second.json.items).toHaveLength(1)
    const slugs = [first.json.items[0].slug, second.json.items[0].slug].sort()
    expect(slugs).toEqual(["desk-lamp", "floor-lamp"])
  })
})

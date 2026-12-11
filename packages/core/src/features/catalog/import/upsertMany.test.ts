import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel, loadChannels } from "../../channels"
import { getProduct } from "../products/queries/getProduct"
import type { CatalogCtx, CreateProductInput } from "../products/types"
import { UPSERT_MAX_ENTRIES, upsertMany } from "./upsertMany"

const NOW = 1_700_000_000_000

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function prepare() {
  const conn = openTestDb()
  closers.push(() => conn.close())
  const platform = sqlitePlatform(conn)
  await createDefaultChannel(
    platform,
    { publicId: "chn_main", code: "main", domain: "shop.test" },
    NOW,
  )
  conn
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard', 'S', ?, ?)",
    )
    .run(NOW, NOW)
  const channel = (await loadChannels(platform))[0]
  if (!channel) throw new Error("no default channel")
  const ctx: CatalogCtx = {
    platform,
    channel,
    lang: "en",
    actor: { type: "admin", id: 1, permissions: new Set(["products:write"]) },
    now: NOW,
    requestId: "req_upsert",
  }
  const rows = (table: string) => conn.prepare(`SELECT count(*) FROM ${table}`).pluck().get()
  return { conn, ctx, rows }
}

const entry = (
  name: string,
  slug: string,
  sku: string,
  extra: Partial<CreateProductInput> = {},
): CreateProductInput => ({
  translations: [{ lang: "en", name, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
  ...extra,
})

const statuses = (results: Awaited<ReturnType<typeof upsertMany>>) =>
  results.map((result) => (result.ok ? result.status : result.code))

describe("upsertMany", () => {
  it("creates the missing products and returns one result per entry", async () => {
    const { ctx, rows } = await prepare()
    const results = await upsertMany(ctx, [
      entry("Alpha", "alpha", "SKU-A"),
      entry("Bravo", "bravo", "SKU-B"),
    ])
    expect(statuses(results)).toEqual(["created", "created"])
    expect(results.map((result) => result.index)).toEqual([0, 1])
    expect(rows("products")).toBe(2)
  })

  it("a second identical run writes nothing: unchanged, same version, no new audit", async () => {
    const { ctx, rows } = await prepare()
    const items = [entry("Alpha", "alpha", "SKU-A"), entry("Bravo", "bravo", "SKU-B")]
    const first = await upsertMany(ctx, items)
    const auditAfterFirst = rows("audit_log")
    const outboxAfterFirst = rows("outbox")

    const second = await upsertMany(ctx, items)
    expect(statuses(second)).toEqual(["unchanged", "unchanged"])
    expect(rows("audit_log")).toBe(auditAfterFirst)
    expect(rows("outbox")).toBe(outboxAfterFirst)
    const firstId = first[0]?.ok ? first[0].publicId : ""
    expect((await getProduct(ctx, firstId))?.version).toBe(0)
  })

  it("changed content updates the found product and bumps its version", async () => {
    const { ctx } = await prepare()
    const created = await upsertMany(ctx, [entry("Alpha", "alpha", "SKU-A")])
    const publicId = created[0]?.ok ? created[0].publicId : ""

    const updated = await upsertMany(ctx, [
      entry("Alpha Two", "alpha", "SKU-A", { status: "active", robots: "noindex" }),
    ])
    expect(updated[0]).toMatchObject({ ok: true, status: "updated", publicId, version: 1 })
    const detail = await getProduct(ctx, publicId)
    expect(detail).toMatchObject({ status: "active", robots: "noindex", version: 1 })
    expect(detail?.translations[0]?.name).toBe("Alpha Two")

    const again = await upsertMany(ctx, [
      entry("Alpha Two", "alpha", "SKU-A", { status: "active", robots: "noindex" }),
    ])
    expect(statuses(again)).toEqual(["unchanged"])
  })

  it("applies status through the same update path, with audit and reindex side effects", async () => {
    const { conn, ctx, rows } = await prepare()
    const [created] = await upsertMany(ctx, [entry("Alpha", "alpha", "SKU-A")])
    if (!created?.ok) throw new Error("create failed")
    expect((await getProduct(ctx, created.publicId))?.status).toBe("draft")
    // Drain the create's reindex job so the update's enqueue is visible (pending jobs dedupe by product).
    conn.prepare("DELETE FROM outbox").run()
    const auditBefore = rows("audit_log")

    const [updated] = await upsertMany(ctx, [
      entry("Alpha", "alpha", "SKU-A", { status: "active" }),
    ])
    expect(updated).toMatchObject({ ok: true, status: "updated" })
    expect((await getProduct(ctx, created.publicId))?.status).toBe("active")
    expect(rows("audit_log")).toBe(Number(auditBefore) + 1)
    expect(conn.prepare("SELECT kind, dedupe_key FROM outbox").get()).toEqual({
      kind: "reindex",
      dedupe_key: `product:${created.publicId}`,
    })

    const [blank] = await upsertMany(ctx, [entry("Alpha", "alpha", "SKU-A")])
    expect(blank).toMatchObject({ ok: true, status: "unchanged" })
    expect((await getProduct(ctx, created.publicId))?.status).toBe("active")
  })

  it("keeps the languages and fields the entry leaves out", async () => {
    const { ctx } = await prepare()
    const full = {
      translations: [
        { lang: "en", name: "Lamp", slug: "lamp", description: "Warm light" },
        { lang: "tr", name: "Lamba", slug: "lamba" },
      ],
      variants: [{ sku: "LAMP-1", taxCategoryCode: "standard" }],
    }
    const [created] = await upsertMany(ctx, [full])
    if (!created?.ok) throw new Error("create failed")
    const patch = { ...full, translations: [{ lang: "en", name: "Desk lamp" }] }
    expect((await upsertMany(ctx, [patch]))[0]).toMatchObject({ status: "updated" })
    const translations = (await getProduct(ctx, created.publicId))?.translations
    expect(translations).toHaveLength(2)
    expect(translations?.find((t) => t.lang === "en")).toMatchObject({
      name: "Desk lamp",
      slug: "lamp",
      description: "Warm light",
    })
    expect((await upsertMany(ctx, [patch]))[0]).toMatchObject({ status: "unchanged" })
  })

  it("a bad entry reports its code and the rest of the batch still commits", async () => {
    const { ctx, rows } = await prepare()
    const results = await upsertMany(ctx, [
      entry("Alpha", "alpha", "SKU-A"),
      entry("Bravo", "alpha", "SKU-B"),
      entry("Charlie", "charlie", "SKU-C"),
      entry("Delta", "delta", "SKU-D", {
        variants: [{ sku: "SKU-D", taxCategoryCode: "missing" }],
      }),
    ])
    expect(statuses(results)).toEqual(["created", "CONFLICT", "created", "INVALID_INPUT"])
    expect(results[1]).toMatchObject({ index: 1, ok: false })
    expect(rows("products")).toBe(2)
  })

  it("generates a missing slug and a re-import stays unchanged", async () => {
    const { ctx } = await prepare()
    const payload: CreateProductInput = {
      translations: [{ lang: "en", name: "Blue Mug" }],
      variants: [{ sku: "MUG-1", taxCategoryCode: "standard" }],
    }
    const first = await upsertMany(ctx, [payload])
    expect(statuses(first)).toEqual(["created"])
    const publicId = first[0]?.ok ? first[0].publicId : ""
    expect((await getProduct(ctx, publicId))?.translations[0]?.slug).toBe("blue-mug")

    const second = await upsertMany(ctx, [payload])
    expect(statuses(second)).toEqual(["unchanged"])
  })

  it("two same-named entries in one batch get distinct slugs", async () => {
    const { ctx } = await prepare()
    const results = await upsertMany(ctx, [
      {
        translations: [{ lang: "en", name: "Twin" }],
        variants: [{ sku: "TWIN-1", taxCategoryCode: "standard" }],
      },
      {
        translations: [{ lang: "en", name: "Twin" }],
        variants: [{ sku: "TWIN-2", taxCategoryCode: "standard" }],
      },
    ])
    expect(statuses(results)).toEqual(["created", "created"])
    const ids = results.flatMap((result) => (result.ok ? [result.publicId] : []))
    const slugs = await Promise.all(
      ids.map(async (publicId) => (await getProduct(ctx, publicId))?.translations[0]?.slug),
    )
    expect(slugs).toEqual(["twin", "twin-2"])
  })

  it("rejects an empty batch and more than 500 entries without writing", async () => {
    const { ctx, rows } = await prepare()
    await expect(upsertMany(ctx, [])).rejects.toMatchObject({ code: "INVALID_INPUT" })
    const many = Array.from({ length: UPSERT_MAX_ENTRIES + 1 }, (_, i) =>
      entry(`P${i}`, `p-${i}`, `SKU-${i}`),
    )
    await expect(upsertMany(ctx, many)).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(rows("products")).toBe(0)
  })
})

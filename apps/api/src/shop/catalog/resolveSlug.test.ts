import {
  createChannelRegistry,
  createDefaultChannel,
  createProduct,
  loadChannels,
  reindexProduct,
  resolveSlug,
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

/** Active "Desk Lamp" product at `desk-lamp`, seeded into the read model. */
async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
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
  await reindexProduct(platform, product.publicId)

  const setSlug = async (slug: string, version: number) => {
    await updateProduct(ctx, {
      publicId: product.publicId,
      version,
      patch: {},
      translations: [{ lang: "en", name: "Desk Lamp", slug }],
    })
    await reindexProduct(platform, product.publicId)
  }
  const setStatus = async (status: "draft" | "active" | "archived", version: number) => {
    await updateProduct(ctx, { publicId: product.publicId, version, patch: { status } })
    await reindexProduct(platform, product.publicId)
  }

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
  const get = (path: string) => app.request(`http://${HOST}/api/catalog/${path}`)
  return { platform, sqlite, channel, product: product.publicId, call, get, setSlug, setStatus }
}

describe("shop catalog resolveSlug", () => {
  it("an old slug resolves to the current one only while the product is visible", async () => {
    const h = await harness()
    await h.setSlug("desk-lamp-2", 0)

    expect((await h.call("product", { slug: "desk-lamp" })).status).toBe(404)
    const resolved = await h.call("resolveSlug", { slug: "desk-lamp" })
    expect(resolved.status).toBe(200)
    expect(resolved.json).toEqual({ slug: "desk-lamp-2" })
    expect((await h.call("resolveSlug", { slug: "desk-lamp-2" })).status).toBe(404)
    expect((await h.call("resolveSlug", { slug: "nope" })).status).toBe(404)

    // The reindex job removes the old slug's product_view row, so the 301 has to come from history.
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM product_view WHERE slug = 'desk-lamp'")
        .pluck()
        .get(),
    ).toBe(0)
    const get = await h.get("resolve-slug?slug=desk-lamp")
    expect(get.status).toBe(200)
    expect(get.headers.get("cache-tag")).toContain(`product:${h.product}`)

    await h.setStatus("draft", 1)
    expect((await h.call("resolveSlug", { slug: "desk-lamp" })).status).toBe(404)

    // Another channel has no product_view row; history alone must not leak the product.
    expect(
      await resolveSlug(
        { platform: h.platform, channel: { ...h.channel, id: 999 }, lang: "en" },
        "desk-lamp",
      ),
    ).toBeNull()
  })
})

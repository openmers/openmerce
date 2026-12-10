import {
  createChannelRegistry,
  createDefaultChannel,
  createProduct,
  loadChannels,
  reindexProduct,
  updateChannel,
  updateProduct,
} from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
export const HOST = "shop.test"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** `GET /api/catalog/<kebab-name>?<query>` of a catalog procedure name and its input. */
export function catalogUrl(name: string, input: Record<string, unknown> = {}): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(input)) {
    for (const item of [value].flat()) if (item !== undefined) query.append(key, String(item))
  }
  const path = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
  return `/api/catalog/${path}${query.size ? `?${query}` : ""}`
}

export async function harness() {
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
  const [created] = await loadChannels(platform)
  if (!created) throw new Error("no default channel")
  await updateChannel(
    platform,
    created.id,
    { defaultCurrency: "USD", currencies: ["USD"], defaultLang: "en", langs: ["en", "tr"] },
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
    translations: [
      { lang: "en", name: "Desk Lamp", slug: "desk-lamp" },
      { lang: "tr", name: "Masa Lambası", slug: "masa-lambasi" },
    ],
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
  const call = async (path: string, input: Record<string, unknown>) => {
    const res = await app.request(`http://${HOST}${catalogUrl(path, input)}`)
    // biome-ignore lint/suspicious/noExplicitAny: test reads nested response fields loosely
    return { status: res.status, json: (await res.json()) as any }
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

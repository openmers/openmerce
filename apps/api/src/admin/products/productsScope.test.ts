import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Sahip", email: "sahip@example.com", password: "dogru-parola-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** Same pattern as `products.test.ts`: real SQLite + migrations + default channel. */
async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const call = (path: string, input?: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  const setup = () =>
    sqlite.write
      .prepare(
        "INSERT OR IGNORE INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard','Standard',?,?)",
      )
      .run(NOW, NOW)
  return { app, platform, sqlite, call, setup }
}

type H = Awaited<ReturnType<typeof harness>>

const cookieOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("om_a="))
const pair = (setCookie: string | undefined) => setCookie?.split(";")[0] ?? ""

async function setupAndLogin(h: H): Promise<string> {
  expect((await h.call("setup/create", OWNER)).status).toBe(200)
  const res = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
  expect(res.status).toBe(200)
  return pair(cookieOf(res))
}

function insertPolicy(h: H, adminId: number, condition: unknown) {
  h.sqlite.write
    .prepare(
      `INSERT INTO access_policies
         (public_id, name, role_id, admin_id, resource, condition, active, created_at, updated_at)
       VALUES ('pol_product_scope', 'test', NULL, ?, 'products', ?, 1, ?, ?)`,
    )
    .run(adminId, JSON.stringify(condition), NOW, NOW)
}

describe("admin product access policies", () => {
  it("a channel policy hides out-of-scope products from list, detail and cursor pages", async () => {
    const h = await harness()
    const owner = await setupAndLogin(h)
    h.setup()
    const ownerProducts = rpcTestClient(h.app, HOST, owner).admin.products
    const create = async (suffix: string) => {
      const res = await ownerProducts.create.$post({
        json: {
          translations: [{ lang: "en", name: `Product ${suffix}`, slug: `product-${suffix}` }],
          variants: [{ sku: `P-${suffix}`, taxCategoryCode: "standard" }],
        },
      })
      expect(res.status).toBe(200)
      return ((await res.json()) as { publicId: string }).publicId
    }
    const inScope = [await create("a"), await create("b")]
    const hidden = await create("c")

    const secondary = Number(
      h.sqlite.write
        .prepare(
          `INSERT INTO channels
             (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
           VALUES ('chn_secondary01', 'secondary', 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
        )
        .run(NOW, NOW).lastInsertRowid,
    )
    const assign = h.sqlite.write.prepare(
      `INSERT INTO product_channels (product_id, channel_id, created_at)
       VALUES ((SELECT id FROM products WHERE public_id = ?), ?, ?)`,
    )
    for (const publicId of inScope) assign.run(publicId, secondary, NOW)

    const restricted = await createAdminUser(h.sqlite.write, {
      email: "product-scope@example.com",
      password: "scope-password-123",
      role: { code: "product_scope", permissions: ["products:read"] },
      now: NOW,
    })
    insertPolicy(h, restricted.id, { channel: secondary })
    const login = await h.call("auth/login", {
      email: "product-scope@example.com",
      password: "scope-password-123",
    })
    const cookie = pair(cookieOf(login))
    const products = rpcTestClient(h.app, HOST, cookie).admin.products

    expect(
      (
        (await (await products.list.$post({ json: { limit: 100 } })).json()) as {
          items: { publicId: string }[]
        }
      ).items
        .map((p) => p.publicId)
        .sort(),
    ).toEqual([...inScope].sort())

    const firstBody = (await (await products.list.$post({ json: { limit: 1 } })).json()) as {
      items: { publicId: string }[]
      nextCursor: string | null
    }
    expect(firstBody.nextCursor).not.toBeNull()
    const secondBody = (await (
      await products.list.$post({ json: { limit: 1, cursor: firstBody.nextCursor ?? undefined } })
    ).json()) as { items: { publicId: string }[]; nextCursor: string | null }
    expect([...firstBody.items, ...secondBody.items].map((p) => p.publicId).sort()).toEqual(
      [...inScope].sort(),
    )
    expect(secondBody.nextCursor).toBeNull()

    expect((await products.get.$post({ json: { publicId: hidden } })).status).toBe(404)
    expect((await products.get.$post({ json: { publicId: inScope[0] ?? "" } })).status).toBe(200)
    expect(
      (
        (await (await ownerProducts.list.$post({ json: { limit: 100 } })).json()) as {
          items: unknown[]
        }
      ).items,
    ).toHaveLength(3)
  })
})

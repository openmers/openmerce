import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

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
  return { platform, sqlite, call, setup }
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
    const create = async (suffix: string) => {
      const res = await h.call(
        "products/create",
        {
          translations: [{ lang: "en", name: `Product ${suffix}`, slug: `product-${suffix}` }],
          variants: [{ sku: `P-${suffix}`, taxCategoryCode: "standard" }],
        },
        owner,
      )
      expect(res.status).toBe(200)
      return ((await res.json()) as { json: { publicId: string } }).json.publicId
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

    expect(
      (
        (await (await h.call("products/list", { limit: 100 }, cookie)).json()) as {
          json: { items: { publicId: string }[] }
        }
      ).json.items
        .map((p) => p.publicId)
        .sort(),
    ).toEqual([...inScope].sort())

    const firstBody = (await (await h.call("products/list", { limit: 1 }, cookie)).json()) as {
      json: { items: { publicId: string }[]; nextCursor: string | null }
    }
    expect(firstBody.json.nextCursor).not.toBeNull()
    const secondBody = (await (
      await h.call("products/list", { limit: 1, cursor: firstBody.json.nextCursor }, cookie)
    ).json()) as { json: { items: { publicId: string }[]; nextCursor: string | null } }
    expect(
      [...firstBody.json.items, ...secondBody.json.items].map((p) => p.publicId).sort(),
    ).toEqual([...inScope].sort())
    expect(secondBody.json.nextCursor).toBeNull()

    expect((await h.call("products/get", { publicId: hidden }, cookie)).status).toBe(404)
    expect((await h.call("products/get", { publicId: inScope[0] }, cookie)).status).toBe(200)
    expect(
      (
        (await (await h.call("products/list", { limit: 100 }, owner)).json()) as {
          json: { items: unknown[] }
        }
      ).json.items,
    ).toHaveLength(3)
  })
})

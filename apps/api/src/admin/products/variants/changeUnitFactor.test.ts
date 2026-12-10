import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { harness, NOW, OWNER, setupAndLogin } from "../__testing__/harness"

const PRODUCT = {
  translations: [{ lang: "en", name: "Bundle", slug: "bundle" }],
  variants: [{ sku: "U-1", taxCategoryCode: "standard" }],
}

/** Owner cookie plus the one variant's public id; the product is created through the admin API. */
async function seedVariant(h: Awaited<ReturnType<typeof harness>>) {
  h.setup()
  const cookie = await setupAndLogin(h)
  const created = (await (await h.call("products/create", PRODUCT, cookie)).json()) as {
    publicId: string
  }
  const detail = (await (
    await h.call("products/get", { publicId: created.publicId }, cookie)
  ).json()) as { variants: { publicId: string }[] }
  const variantId = detail.variants[0]?.publicId
  if (!variantId) throw new Error("variant missing")
  return { cookie, variantId }
}

describe("admin.product variants changeUnitFactor", () => {
  it("returns 403 without products:write", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_rolsuz00001",
      name: "R",
      email: "r@example.com",
      password: "rolsuz-parola-1",
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "r@example.com",
      password: "rolsuz-parola-1",
    })
    const cookie = login.headers
      .getSetCookie()
      .find((c) => c.startsWith("om_a="))
      ?.split(";")[0]

    const denied = await h.call(
      "products/variants/changeUnitFactor",
      { variantId: "var_x", unitFactor: 2 },
      cookie,
    )
    expect(denied.status).toBe(403)
  })

  it("returns 409 while an open reservation includes the variant", async () => {
    const h = await harness()
    const { cookie, variantId } = await seedVariant(h)
    const variant = h.sqlite.write
      .prepare("SELECT id FROM product_variants WHERE public_id = ?")
      .get(variantId) as { id: number }
    const channel = h.sqlite.write
      .prepare("SELECT id FROM channels WHERE public_id = 'chn_main'")
      .get() as { id: number }
    const payment = h.sqlite.write
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES ('manual', 'Manual', 0, 'manual', ?, ?)`,
      )
      .run(NOW, NOW)
    h.sqlite.write
      .prepare(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES ('rsv_1', 0, ?, ?, ?, 'active', ?, ?, ?)`,
      )
      .run(
        channel.id,
        JSON.stringify({ allocation: [{ variantId: variant.id, locationId: 1, quantity: 2 }] }),
        Number(payment.lastInsertRowid),
        NOW,
        NOW,
        NOW,
      )

    const res = await h.call(
      "products/variants/changeUnitFactor",
      { variantId, unitFactor: 12 },
      cookie,
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: "CONFLICT" })
  })

  it("changes the factor and writes the audit row when nothing references it", async () => {
    const h = await harness()
    const { cookie, variantId } = await seedVariant(h)

    const ok = await h.call(
      "products/variants/changeUnitFactor",
      { variantId, unitFactor: 12 },
      cookie,
    )
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ok: true })

    const row = h.sqlite.write
      .prepare("SELECT unit_factor, version FROM product_variants WHERE public_id = ?")
      .get(variantId) as { unit_factor: number; version: number }
    expect(row).toEqual({ unit_factor: 12, version: 1 })

    const audit = h.sqlite.write
      .prepare(
        `SELECT action, entity_type, entity_public_id FROM audit_log
         WHERE entity_public_id = ? AND action = 'stock:write'`,
      )
      .get(variantId) as { action: string; entity_type: string; entity_public_id: string }
    expect(audit).toEqual({
      action: "stock:write",
      entity_type: "product_variant",
      entity_public_id: variantId,
    })
  })
})

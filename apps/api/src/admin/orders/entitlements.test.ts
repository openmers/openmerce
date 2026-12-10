import { createDefaultChannel, ensureEntitlements } from "@openmers/core"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, guestPurchase, NOW } from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** Attaches a ready private file to the harness's digital variant so grants have a media target. */
function attachFile(h: Awaited<ReturnType<typeof commerceHarness>>) {
  const media = h.run(
    `INSERT INTO media (public_id, status, bucket, key, created_at, updated_at)
     VALUES ('med_ent00000001', 'ready', 'private', 'private/files/pen.pdf', ?, ?)`,
    NOW,
    NOW,
  )
  h.run(
    `INSERT INTO digital_assets (variant_id, media_id, version, label, created_at)
     VALUES ((SELECT id FROM product_variants LIMIT 1), ?, 1, 'Pen manual', ?)`,
    media,
    NOW,
  )
}

describe("admin order entitlements", () => {
  it("lists digital entitlements read-only and 404s an order from another channel", async () => {
    const h = await commerceHarness(closers)
    attachFile(h)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const channelId = h.one<number>("SELECT channel_id FROM orders WHERE public_id = ?", order.id)

    const empty = await a.call("admin/orders/entitlements/list", { orderId: order.id })
    expect(empty.status).toBe(200)
    expect(empty.json.items).toEqual([])
    expect(h.one<number>("SELECT count(*) FROM digital_entitlements")).toBe(0)

    await ensureEntitlements(
      { platform: h.platform, now: NOW },
      { orderPublicId: order.id, channelId },
    )
    const listed = await a.call("admin/orders/entitlements/list", { orderId: order.id })
    expect(listed.status).toBe(200)
    expect(listed.json.items).toEqual([
      {
        publicId: expect.stringMatching(/^ent_/),
        label: "Pen manual",
        downloads: 0,
        downloadLimit: 5,
        remaining: 5,
        expiresAt: expect.any(Number),
        revokedAt: null,
      },
    ])

    h.run("UPDATE channels SET is_default = 0")
    const otherPublicId = await createDefaultChannel(
      h.platform,
      { code: "other", domain: "other.test" },
      NOW,
    )
    const otherChannelId = h.one<number>(
      "SELECT id FROM channels WHERE public_id = ?",
      otherPublicId,
    )
    h.run("UPDATE orders SET channel_id = ? WHERE public_id = ?", otherChannelId, order.id)
    expect((await a.call("admin/orders/entitlements/list", { orderId: order.id })).status).toBe(404)
  })
})

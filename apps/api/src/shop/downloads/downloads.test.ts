import { afterEach, describe, expect, it } from "vitest"
import {
  commerceHarness,
  type Harness,
  NOW,
  paidEvent,
  signedIn,
  WEBHOOK_SECRET,
} from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** Attaches a ready private file to the harness's digital variant. */
function attachFile(h: Harness) {
  const media = h.run(
    `INSERT INTO media (public_id, status, bucket, key, created_at, updated_at)
     VALUES ('med_file000001', 'ready', 'private', 'private/files/pen.pdf', ?, ?)`,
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

/** Card purchase by `c` settled by the fake webhook; returns the order id and guest token. */
async function buy(h: Harness, c: ReturnType<Harness["client"]>, key: string) {
  await c.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
  const r = await c.call(
    "shop/checkout/reserve",
    { paymentMethod: "card", email: "buyer@example.com" },
    { "idempotency-key": key },
  )
  const rsv = r.json.reservation as string
  await h.webhook("card", await h.fake.request(paidEvent(rsv, 1000), WEBHOOK_SECRET))
  const back = await c.call("shop/checkout/return", { reservation: rsv })
  return { orderId: back.json.order.id as string, token: back.json.guestToken as string | null }
}

describe("shop downloads", () => {
  it("own order lists and claims; another customer's is 404", async () => {
    const h = await commerceHarness(closers)
    attachFile(h)
    const jane = await signedIn(h, "jane@example.com")
    const { orderId } = await buy(h, jane, "jane-dl-key-0001")
    const list = await jane.call("shop/downloads/list", { orderId })
    expect(list.status).toBe(200)
    expect(list.json.items).toEqual([
      {
        id: expect.stringMatching(/^ent_/),
        label: "Pen manual",
        remaining: 5,
        expiresAt: expect.any(Number),
      },
    ])
    const id = list.json.items[0].id as string
    const claim = await jane.call("shop/downloads/claim", { id })
    expect(claim.status).toBe(200)
    expect(claim.json.url).toContain("private/files/pen.pdf")

    const bob = await signedIn(h, "bob@example.com")
    expect((await bob.call("shop/downloads/list", { orderId })).status).toBe(404)
    expect((await bob.call("shop/downloads/claim", { id })).status).toBe(404)
    expect((await h.client().call("shop/downloads/claim", { id })).status).toBe(401)
    expect(h.one<number>("SELECT downloads FROM digital_entitlements")).toBe(1)
  })

  it("a guest uses the otk_ token for both calls", async () => {
    const h = await commerceHarness(closers)
    attachFile(h)
    const { token } = await buy(h, h.client(), "guest-dl-key-0001")
    if (!token) throw new Error("no guest token")
    const list = await h.client().call("shop/downloads/list", { token })
    expect(list.json.items).toHaveLength(1)
    const id = list.json.items[0].id as string
    expect((await h.client().call("shop/downloads/claim", { id, token })).status).toBe(200)
    expect((await h.client().call("shop/downloads/list", { token: "otk_wrong" })).status).toBe(404)
    expect((await h.client().call("shop/downloads/claim", { id, token: "otk_wrong" })).status).toBe(
      404,
    )
    // Another guest's valid token opens only their own order.
    const other = await buy(h, h.client(), "guest-dl-key-0002")
    if (!other.token) throw new Error("no guest token")
    const foreign = await h.client().call("shop/downloads/claim", { id, token: other.token })
    expect(foreign.status).toBe(404)
    expect(
      h.one<number>("SELECT downloads FROM digital_entitlements WHERE public_id = ?", id),
    ).toBe(1)
  })
})

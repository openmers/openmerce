import { png } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  type Harness,
  paidEvent,
  WEBHOOK_SECRET,
} from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

type Client = ReturnType<Harness["client"]>

/** create → direct `PUT` (memory driver: the path is the key) → confirm, as the storefront does. */
async function upload(h: Harness, c: Client, bytes: Uint8Array) {
  const t = await c.call("shop/uploads/create", { mime: "image/png", bytes: bytes.byteLength })
  await h.storage.put(decodeURIComponent(new URL(t.json.uploadUrl).pathname.slice(1)), bytes)
  return (await c.call("shop/uploads/confirm", { id: t.json.id })).json
}

describe("personalization image", () => {
  it("travels from the cart line to the order; refuses foreign or fake references", async () => {
    const h = await commerceHarness(closers)
    h.run(
      "UPDATE products SET personalization = ?",
      JSON.stringify({ enabled: true, fields: [{ key: "photo", type: "image" }] }),
    )
    const buyer = h.client()
    const other = h.client()
    const image = await upload(h, buyer, png(400, 300))
    expect(image.status).toBe("ready")

    // a file declared as PNG whose bytes are SVG is rejected by content
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    expect(await upload(h, other, svg)).toMatchObject({ status: "rejected", reason: "type" })

    const add = (c: Client, photo: string) =>
      c.call("shop/cart/addLine", { variant: h.variant, quantity: 1, personalization: { photo } })
    for (const photo of [image.id, "med_doesnotexist", "private/personalization/x.png"]) {
      const refused = await add(other, photo)
      expect(refused.status).toBe(400)
      expect(refused.json.data).toEqual({ field: { key: "photo", reason: "MEDIA_NOT_FOUND" } })
    }

    expect((await add(buyer, image.id)).status).toBe(200)
    const r = await buyer.call(
      "shop/checkout/reserve",
      { paymentMethod: "card", email: "buyer@example.com" },
      { "idempotency-key": "key-photo" },
    )
    const rsv = r.json.reservation as string
    await h.webhook("card", await h.fake.request(paidEvent(rsv, 1000), WEBHOOK_SECRET))
    const order = (await buyer.call("shop/checkout/return", { reservation: rsv })).json.order

    const a = await admin(h)
    const got = await a.call("admin/orders/get", { id: order.id })
    expect(got.json.order.lines[0].personalization).toEqual({ photo: image.id })
    expect(got.json.order.lines[0].images.photo).toContain("/private/personalization/")

    // a value pointing at another cart's upload never yields a link
    const foreign = await upload(h, other, png(10, 10))
    h.run("UPDATE order_lines SET personalization = ?", JSON.stringify({ photo: foreign.id }))
    expect((await a.call("admin/orders/get", { id: order.id })).json.order.lines[0].images).toEqual(
      {},
    )
  })
})

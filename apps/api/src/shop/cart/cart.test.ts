import { png } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, type Harness } from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("shop cart line title", () => {
  it("resolves name in the request language, falls back to the default language, and adds sku", async () => {
    const h = await commerceHarness(closers)
    const productId = h.one<number>("SELECT id FROM products LIMIT 1")
    // `de` is offered by the channel but has no translation: it must fall back like order creation.
    h.run("UPDATE channels SET langs = ?", JSON.stringify(["en", "tr", "de"]))
    h.run(
      `INSERT INTO product_translations
        (product_id, lang, channel_id, name, slug, created_at, updated_at)
       VALUES (?, 'tr', NULL, 'Kalem', 'kalem', ?, ?)`,
      productId,
      1,
      1,
    )

    const c = h.client()
    const tr = await c.call(
      "shop/cart/addLine",
      { variant: h.variant, quantity: 2 },
      { "x-openmers-lang": "tr" },
    )
    expect(tr.status).toBe(200)
    expect(tr.json.cart.lines[0]).toMatchObject({ name: "Kalem", sku: "PEN-1", quantity: 2 })

    const en = await c.call("shop/cart/get", {}, { "x-openmers-lang": "en" })
    expect(en.json.cart.lines[0]).toMatchObject({ name: "Pen", sku: "PEN-1" })

    const de = await c.call("shop/cart/get", {}, { "x-openmers-lang": "de" })
    expect(de.json.cart.lines[0]).toMatchObject({ name: "Pen", sku: "PEN-1" })
  })
})

type Client = ReturnType<Harness["client"]>

/** create → direct `PUT` (memory driver: the path is the key) → confirm, as the storefront does. */
async function upload(h: Harness, c: Client) {
  const bytes = png(20, 20)
  const t = await c.call("shop/uploads/create", { mime: "image/png", bytes: bytes.byteLength })
  await h.storage.put(decodeURIComponent(new URL(t.json.uploadUrl).pathname.slice(1)), bytes)
  return (await c.call("shop/uploads/confirm", { id: t.json.id })).json
}

describe("shop cart personalization images", () => {
  it("links only the caller's own cart uploads and stays uncached", async () => {
    const h = await commerceHarness(closers)
    h.run(
      "UPDATE products SET personalization = ?",
      JSON.stringify({ enabled: true, fields: [{ key: "photo", type: "image" }] }),
    )
    const buyer = h.client()
    const other = h.client()
    const image = await upload(h, buyer)
    expect(image.status).toBe("ready")
    const foreign = await upload(h, other)
    expect(foreign.status).toBe("ready")

    expect(
      (
        await buyer.call("shop/cart/addLine", {
          variant: h.variant,
          quantity: 1,
          personalization: { photo: image.id },
        })
      ).status,
    ).toBe(200)

    const own = await buyer.call("shop/cart/get")
    expect(own.res.headers.get("cache-control")).toBe("no-store")
    expect(own.json.cart.lines[0].images.photo).toContain("/private/personalization/")

    // a value pointing at another cart's upload never yields a link
    h.run("UPDATE cart_lines SET personalization = ?", JSON.stringify({ photo: foreign.id }))
    expect((await buyer.call("shop/cart/get")).json.cart.lines[0].images).toEqual({})
  })
})

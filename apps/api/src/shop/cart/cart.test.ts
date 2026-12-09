import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness } from "../checkout/testHarness"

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

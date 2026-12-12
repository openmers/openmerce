import { png } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, type Harness, signedIn } from "../checkout/testHarness"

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

describe("shop cart sign-in adoption", () => {
  it("adopts a guest cart with lines over the customer's empty cart", async () => {
    const h = await commerceHarness(closers)
    const customer = await signedIn(h, "buyer@example.com")
    const customerId = h.one<number>("SELECT id FROM customers WHERE email = 'buyer@example.com'")
    h.run(
      `INSERT INTO carts (public_id, channel_id, customer_id, currency, coupon_codes, expires_at,
        created_at, updated_at) VALUES ('cart_empty', (SELECT id FROM channels LIMIT 1), ?, 'USD',
        '[]', ?, 1, 1)`,
      customerId,
      Date.now() + 86_400_000,
    )
    const guest = h.client()
    expect(
      (await guest.call("shop/cart/addLine", { variant: h.variant, quantity: 2 })).status,
    ).toBe(200)
    const both = h.client({
      om_s: customer.jar.get("om_s") as string,
      om_c: guest.jar.get("om_c") as string,
    })
    const got = await both.call("shop/cart/get")
    expect(got.json.cart.lines).toHaveLength(1)
    expect(got.json.cart.lines[0].quantity).toBe(2)
    expect(h.one<string>("SELECT status FROM carts WHERE public_id = 'cart_empty'")).toBe("closed")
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

describe("shop cart line quantity cap", () => {
  it("caps the merged quantity of the same line at 9999", async () => {
    const h = await commerceHarness(closers)
    const c = h.client()
    expect((await c.call("shop/cart/addLine", { variant: h.variant, quantity: 9999 })).status).toBe(
      200,
    )
    const again = await c.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
    expect(again.status).toBe(200)
    expect(again.json.cart.lines[0].quantity).toBe(9999)
  })
})

describe("shop cart personalization input bounds", () => {
  it("rejects oversized personalization at the boundary and accepts a normal one", async () => {
    const h = await commerceHarness(closers)
    h.run(
      "UPDATE products SET personalization = ?",
      JSON.stringify({
        enabled: true,
        fields: [
          { key: "name", type: "text", maxLength: 1000 },
          { key: "gift", type: "boolean" },
        ],
      }),
    )
    const c = h.client()
    const add = (personalization: unknown) =>
      c.call("shop/cart/addLine", { variant: h.variant, quantity: 1, personalization })

    const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`f${i}`, "x"]))
    expect((await add(many)).status).toBe(400)
    expect((await add({ ["k".repeat(65)]: "x" })).status).toBe(400)
    expect((await add({ name: "x".repeat(4001) })).status).toBe(400)
    expect((await add({ name: { nested: true } })).status).toBe(400)

    const ok = await add({ name: "😀".repeat(1000), gift: true })
    expect(ok.status).toBe(200)
    expect(ok.json.cart.lines[0].personalization).toMatchObject({ gift: true })
  })
})

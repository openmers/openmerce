import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  guestPurchase,
  type Harness,
  NOW,
  signedIn,
} from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const productOf = (h: Harness) =>
  h.one<string>(
    "SELECT p.public_id FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.public_id = ?",
    h.variant,
  )
const customerOf = (h: Harness, email: string) =>
  h.one<number>("SELECT id FROM customers WHERE email_normalized = ?", email)

async function enabled(h: Harness) {
  const adm = await admin(h)
  const r = await adm.call("admin/wishlist/settings/update", { enabled: true })
  expect(r.json).toEqual({ enabled: true })
  return adm
}

describe("shop wishlist", () => {
  it("is off by default and answers 404 until an admin enables it", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const productId = productOf(h)
    expect((await a.call("shop/wishlist/add", { productId })).status).toBe(404)
    expect((await a.call("shop/wishlist/list", {})).status).toBe(404)
    // The storefront reads this to hide the control from signed-out visitors.
    expect((await h.client().call("shop/wishlist/list", {})).status).toBe(404)

    const adm = await enabled(h)
    expect((await adm.call("admin/wishlist/settings/get", {})).json).toEqual({ enabled: true })
    expect((await a.call("shop/wishlist/add", { productId })).status).toBe(200)
  })

  it("keeps each customer's list private", async () => {
    const h = await commerceHarness(closers)
    await enabled(h)
    const a = await signedIn(h, "a@example.com")
    const b = await signedIn(h, "b@example.com")
    const productId = productOf(h)

    expect((await a.call("shop/wishlist/add", { productId })).status).toBe(200)
    expect((await a.call("shop/wishlist/add", { productId })).status).toBe(200)
    expect((await a.call("shop/wishlist/add", { productId, variantId: h.variant })).status).toBe(
      200,
    )
    const own = await a.call("shop/wishlist/list", {})
    expect(own.res.headers.get("cache-control")).toBe("no-store")
    expect(own.json.items).toHaveLength(2)

    expect((await b.call("shop/wishlist/list", {})).json.items).toEqual([])
    expect((await b.call("shop/wishlist/remove", { productId })).json).toEqual({ removed: false })
    expect((await a.call("shop/wishlist/list", {})).json.items).toHaveLength(2)

    expect((await a.call("shop/wishlist/remove", { productId })).json).toEqual({ removed: true })
    expect((await a.call("shop/wishlist/list", {})).json.items).toEqual([
      { productId, variantId: h.variant, createdAt: expect.any(Number) },
    ])
    expect((await h.client().call("shop/wishlist/list", {})).status).toBe(401)
    expect((await a.call("shop/wishlist/add", { productId: "prod_missing" })).status).toBe(404)
  })

  it("refuses an add beyond 200 items", async () => {
    const h = await commerceHarness(closers)
    await enabled(h)
    const a = await signedIn(h, "a@example.com")
    const id = customerOf(h, "a@example.com")
    // Placeholder rows fill the list without seeding 200 products.
    h.run("PRAGMA foreign_keys = OFF")
    for (let i = 0; i < 200; i++) {
      h.run(
        "INSERT INTO bia_wishlist_items (channel_id, customer_id, product_id, created_at) VALUES (1, ?, ?, ?)",
        id,
        100_000 + i,
        NOW,
      )
    }
    h.run("PRAGMA foreign_keys = ON")
    expect((await a.call("shop/wishlist/add", { productId: productOf(h) })).status).toBe(409)
    expect(h.one<number>("SELECT count(*) FROM bia_wishlist_items")).toBe(200)
  })

  it("is part of the data export and is erased with the customer", async () => {
    const h = await commerceHarness(closers)
    const adm = await enabled(h)
    // A purchase links the customer to the channel, which the admin erasure is scoped to.
    await guestPurchase(h, 1, "a@example.com")
    const a = await signedIn(h, "a@example.com")
    const productId = productOf(h)
    await a.call("shop/wishlist/add", { productId })

    const data = await a.call("shop/account/exportData", {})
    expect(data.json.favourites).toEqual([
      { productId, variantId: null, createdAt: expect.any(Number) },
    ])

    const id = customerOf(h, "a@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    h.run("UPDATE orders SET state = 'completed' WHERE customer_id = ?", id)
    expect((await adm.call("admin/customers/anonymize", { id: publicId })).status).toBe(200)
    expect(h.one<number>("SELECT count(*) FROM bia_wishlist_items")).toBe(0)
  })
})

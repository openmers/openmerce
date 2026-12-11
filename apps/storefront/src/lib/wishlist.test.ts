import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import { ACCOUNT_STATUS, runRemoveFavourite } from "./account"
import type { ShopClient } from "./api"
import { loadFavourites, loadWishlistToggle, runWishlistAction } from "./wishlist"

const PRODUCT = "/en/products/lamp"
const CONTEXT = { productPath: PRODUCT, signInPath: "/account/sign-in" }

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

function fakeClient() {
  const wishlist = {
    list: vi.fn().mockResolvedValue({ items: [] }),
    add: vi.fn().mockResolvedValue({ ok: true }),
    remove: vi.fn().mockResolvedValue({ removed: true }),
  }
  return { client: { wishlist } as unknown as ShopClient, wishlist }
}

describe("runWishlistAction", () => {
  it("adds a product-level favourite and redirects back", async () => {
    const { client, wishlist } = fakeClient()
    const target = await runWishlistAction(
      form({ action: "add", productId: "prd_1" }),
      client,
      CONTEXT,
    )
    expect(target).toBe(PRODUCT)
    expect(wishlist.add).toHaveBeenCalledWith({ productId: "prd_1", variantId: undefined })
  })

  it("removes a variant favourite", async () => {
    const { client, wishlist } = fakeClient()
    const target = await runWishlistAction(
      form({ action: "remove", productId: "prd_1", variantId: "var_1" }),
      client,
      CONTEXT,
    )
    expect(target).toBe(PRODUCT)
    expect(wishlist.remove).toHaveBeenCalledWith({ productId: "prd_1", variantId: "var_1" })
  })

  it("sends a signed-out visitor to sign in", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.add.mockRejectedValueOnce(new RpcError("UNAUTHENTICATED"))
    expect(
      await runWishlistAction(form({ action: "add", productId: "prd_1" }), client, CONTEXT),
    ).toBe(CONTEXT.signInPath)
  })

  it("reports a full list and an off app without leaking an error page", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.add.mockRejectedValueOnce(new RpcError("LIMIT_EXCEEDED"))
    expect(
      await runWishlistAction(form({ action: "add", productId: "prd_1" }), client, CONTEXT),
    ).toBe(`${PRODUCT}?wishlist=limit`)

    wishlist.add.mockRejectedValueOnce(new RpcError("APP_DISABLED"))
    expect(
      await runWishlistAction(form({ action: "add", productId: "prd_1" }), client, CONTEXT),
    ).toBe(PRODUCT)
  })

  it("ignores an unknown action without calling the API", async () => {
    const { client, wishlist } = fakeClient()
    expect(await runWishlistAction(form({ action: "explode" }), client, CONTEXT)).toBe(PRODUCT)
    expect(wishlist.add).not.toHaveBeenCalled()
    expect(wishlist.remove).not.toHaveBeenCalled()
  })
})

describe("loadWishlistToggle", () => {
  it("is null when the app is off", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.list.mockRejectedValueOnce(new RpcError("APP_DISABLED"))
    expect(await loadWishlistToggle(client, "prd_1")).toBeNull()
  })

  it("reads as not favourited for a signed-out visitor", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.list.mockRejectedValueOnce(new RpcError("UNAUTHENTICATED"))
    expect(await loadWishlistToggle(client, "prd_1")).toEqual({
      favourited: false,
      signedIn: false,
    })
  })

  it("matches only a product-level row", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.list.mockResolvedValueOnce({
      items: [
        { productId: "prd_1", variantId: "var_1", createdAt: 1 },
        { productId: "prd_1", variantId: null, createdAt: 2 },
      ],
    })
    expect(await loadWishlistToggle(client, "prd_1")).toEqual({ favourited: true, signedIn: true })
  })
})

describe("runRemoveFavourite", () => {
  it("removes a saved row and returns to the overview", async () => {
    const { client, wishlist } = fakeClient()
    const location = await runRemoveFavourite(
      form({ productId: "prd_1", variantId: "var_1" }),
      client,
      { lang: "en", defaultLang: "en" },
    )
    expect(location).toBe(`/account?status=${ACCOUNT_STATUS.favouriteRemoved}`)
    expect(wishlist.remove).toHaveBeenCalledWith({ productId: "prd_1", variantId: "var_1" })
  })

  it("rejects a call without a product and maps a failed removal", async () => {
    const { client, wishlist } = fakeClient()
    expect(await runRemoveFavourite(form({}), client, { lang: "en", defaultLang: "en" })).toBe(
      "/account?error=request_failed",
    )
    wishlist.remove.mockRejectedValueOnce(new Error("boom"))
    expect(
      await runRemoveFavourite(form({ productId: "prd_1" }), client, {
        lang: "en",
        defaultLang: "en",
      }),
    ).toBe("/account?error=request_failed")
  })
})

describe("loadFavourites", () => {
  it("hides the list when the app is off or the visitor is signed out", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.list.mockRejectedValueOnce(new RpcError("APP_DISABLED"))
    expect(await loadFavourites(client)).toBeNull()
    wishlist.list.mockRejectedValueOnce(new RpcError("UNAUTHENTICATED"))
    expect(await loadFavourites(client)).toBeNull()
  })

  it("maps the shop rows to the account model", async () => {
    const { client, wishlist } = fakeClient()
    wishlist.list.mockResolvedValueOnce({
      items: [{ productId: "prd_1", variantId: null, createdAt: 3 }],
    })
    expect(await loadFavourites(client)).toEqual([{ productId: "prd_1", variantId: null }])
  })
})

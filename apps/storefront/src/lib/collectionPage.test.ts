import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { loadCollectionPage } from "./collectionPage"

const DATA = {
  publicId: "col_1",
  name: "Lamps",
  description: null,
  seoTitle: null,
  seoDescription: null,
  robots: null,
  parent: null,
  children: [],
  alternates: [],
} as unknown as Parameters<typeof loadCollectionPage>[1]

function fakeClient() {
  const catalog = {
    list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    facets: vi.fn().mockResolvedValue({ items: [] }),
  }
  return { client: { catalog } as unknown as ShopClient, catalog }
}

async function cursorFor(query: string): Promise<unknown> {
  const { client, catalog } = fakeClient()
  const url = new URL(`https://shop.test/collections/lamps${query}`)
  await loadCollectionPage(client, DATA, "en", "en", "/collections/lamps", url)
  return catalog.list.mock.calls[0]?.[0]?.cursor
}

describe("loadCollectionPage cursor", () => {
  it("passes a valid cursor and falls back to the first page for a malformed one", async () => {
    expect(await cursorFor("?page=abc")).toBe("abc")
    expect(await cursorFor("?page=%20%20")).toBeUndefined()
    expect(await cursorFor(`?page=${"x".repeat(513)}`)).toBeUndefined()
    expect(await cursorFor("")).toBeUndefined()
  })
})

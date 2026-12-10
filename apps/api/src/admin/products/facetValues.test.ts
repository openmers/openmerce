import { reindexProduct } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "./__testing__/harness"

const EN = [{ lang: "en", name: "Color" }]

type H = Awaited<ReturnType<typeof harness>>

function facetsClient(h: H, cookie: string) {
  return rpcTestClient(h.app, HOST, cookie).admin.facets
}
type Facets = ReturnType<typeof facetsClient>

function productsClient(h: H, cookie: string) {
  return rpcTestClient(h.app, HOST, cookie).admin.products
}
type Products = ReturnType<typeof productsClient>

async function addFacet(facets: Facets, code: string) {
  const created = await facets.create.$post({ json: { code, translations: EN } })
  expect(created.status).toBe(200)
}

async function addValue(facets: Facets, facetCode: string, code: string) {
  const created = await facets.values.create.$post({
    json: { facetCode, code, translations: EN },
  })
  expect(created.status).toBe(200)
}

const product = (
  slug: string,
  sku: string,
  facetValues?: { facetCode: string; code: string }[],
) => ({
  translations: [{ lang: "en", name: slug, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
  ...(facetValues === undefined ? {} : { facetValues }),
})

const detailOf = async (products: Products, publicId: string) =>
  (await (await products.get.$post({ json: { publicId } })).json()) as {
    facetValues: { facetCode: string; code: string }[]
  }

describe("admin product facet values", () => {
  it("create, replace, clear and omitted keep the product set", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    const products = productsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")
    await addValue(facetClient, "color", "green")

    const created = await products.create.$post({
      json: product("tee", "T-1", [{ facetCode: "color", code: "red" }]),
    })
    expect(created.status).toBe(200)
    const publicId = ((await created.json()) as { publicId: string }).publicId
    expect((await detailOf(products, publicId)).facetValues).toEqual([
      { facetCode: "color", code: "red" },
    ])

    const replaced = await products.update.$post({
      json: {
        publicId,
        version: 0,
        facetValues: [{ facetCode: "color", code: "green" }],
        patch: {},
      },
    })
    expect(replaced.status).toBe(200)
    expect((await detailOf(products, publicId)).facetValues).toEqual([
      { facetCode: "color", code: "green" },
    ])

    const cleared = await products.update.$post({
      json: { publicId, version: 1, facetValues: [], patch: {} },
    })
    expect(cleared.status).toBe(200)
    expect((await detailOf(products, publicId)).facetValues).toEqual([])

    await products.update.$post({
      json: { publicId, version: 2, facetValues: [{ facetCode: "color", code: "red" }], patch: {} },
    })
    await products.update.$post({ json: { publicId, version: 3, patch: { robots: "noindex" } } })
    expect((await detailOf(products, publicId)).facetValues).toEqual([
      { facetCode: "color", code: "red" },
    ])
  })

  it("unknown facet values are rejected, and an assigned value cannot be deleted", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    const products = productsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")

    const unknown = await products.create.$post({
      json: product("tee", "T-1", [{ facetCode: "color", code: "missing" }]),
    })
    expect(unknown.status).toBe(400)

    const created = await products.create.$post({
      json: product("tee", "T-1", [{ facetCode: "color", code: "red" }]),
    })
    expect(created.status).toBe(200)
    const deleted = await facetClient.values.delete.$post({
      json: { facetCode: "color", code: "red" },
    })
    expect(deleted.status).toBe(409)
  })

  it("writes variant facet values on variant create and update", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    const products = productsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "size")
    await addValue(facetClient, "size", "s")
    await addValue(facetClient, "size", "m")
    const created = (await (
      await products.create.$post({ json: product("tee", "T-1") })
    ).json()) as {
      publicId: string
    }

    const added = (await (
      await products.variants.create.$post({
        json: {
          productPublicId: created.publicId,
          variant: {
            sku: "T-2",
            taxCategoryCode: "standard",
            facetValues: [{ facetCode: "size", code: "m" }],
          },
        },
      })
    ).json()) as { publicId: string }
    const variantId = created.publicId
    const detail = (await (await products.get.$post({ json: { publicId: variantId } })).json()) as {
      variants: { publicId: string; facetValues: { facetCode: string; code: string }[] }[]
    }
    expect(detail.variants.find((row) => row.publicId === added.publicId)?.facetValues).toEqual([
      { facetCode: "size", code: "m" },
    ])

    await products.variants.update.$post({
      json: {
        publicId: added.publicId,
        productPublicId: created.publicId,
        version: 0,
        patch: { facetValues: [{ facetCode: "size", code: "s" }] },
      },
    })
    const after = (await (
      await products.get.$post({ json: { publicId: created.publicId } })
    ).json()) as {
      variants: { publicId: string; facetValues: { facetCode: string; code: string }[] }[]
    }
    expect(after.variants.find((row) => row.publicId === added.publicId)?.facetValues).toEqual([
      { facetCode: "size", code: "s" },
    ])
  })

  it("upsertMany applies facet values through the same schema and core path", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    const products = productsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")
    await addValue(facetClient, "color", "green")
    const call = async (facetValues: { facetCode: string; code: string }[]) => {
      const res = await products.upsertMany.$post({
        json: { items: [product("tee", "U-1", facetValues)] },
      })
      expect(res.status).toBe(200)
      return ((await res.json()) as { value?: { status: string; publicId: string } }[])[0]?.value
    }

    expect(await call([{ facetCode: "color", code: "red" }])).toMatchObject({ status: "created" })
    expect(await call([{ facetCode: "color", code: "red" }])).toMatchObject({ status: "unchanged" })
    const updated = await call([{ facetCode: "color", code: "green" }])
    expect(updated).toMatchObject({ status: "updated" })
    const detail = await detailOf(products, updated?.publicId ?? "")
    expect(detail.facetValues).toEqual([{ facetCode: "color", code: "green" }])
  })

  it("shop facet counts and filtering see the value after the reindex job", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    const products = productsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")
    const created = await products.create.$post({
      json: { ...product("tee", "S-1", [{ facetCode: "color", code: "red" }]), status: "active" },
    })
    const publicId = ((await created.json()) as { publicId: string }).publicId
    await reindexProduct(h.platform, publicId)

    const shop = async (path: string, input: unknown) => {
      const res = await h.app.request(`http://${HOST}/rpc/shop/catalog/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ json: input }),
      })
      return { status: res.status, json: ((await res.json()) as { json: unknown }).json }
    }
    const facets = await shop("facets", {})
    expect((facets.json as { items: unknown[] }).items).toEqual([
      { facet: "color", value: "red", count: 1 },
    ])
    const filtered = await shop("list", { facets: ["color:red"] })
    expect((filtered.json as { items: unknown[] }).items).toHaveLength(1)
  })
})

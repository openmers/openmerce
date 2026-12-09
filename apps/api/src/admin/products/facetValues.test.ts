import { reindexProduct } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, setupAndLogin } from "./__testing__/harness"

const EN = [{ lang: "en", name: "Color" }]

type Facets = ReturnType<typeof facetsClient>

function facetsClient(h: Awaited<ReturnType<typeof harness>>, cookie: string) {
  return rpcTestClient(h.app, HOST, cookie).admin.facets
}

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

const product = (slug: string, sku: string, facetValues?: unknown) => ({
  translations: [{ lang: "en", name: slug, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
  ...(facetValues === undefined ? {} : { facetValues }),
})

const detailOf = async (h: Awaited<ReturnType<typeof harness>>, cookie: string, publicId: string) =>
  (
    (await (await h.call("products/get", { publicId }, cookie)).json()) as {
      json: { facetValues: { facetCode: string; code: string }[] }
    }
  ).json

describe("admin product facet values", () => {
  it("create, replace, clear and omitted keep the product set", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")
    await addValue(facetClient, "color", "green")

    const created = await h.call(
      "products/create",
      product("tee", "T-1", [{ facetCode: "color", code: "red" }]),
      cookie,
    )
    expect(created.status).toBe(200)
    const publicId = ((await created.json()) as { json: { publicId: string } }).json.publicId
    expect((await detailOf(h, cookie, publicId)).facetValues).toEqual([
      { facetCode: "color", code: "red" },
    ])

    const replaced = await h.call(
      "products/update",
      {
        publicId,
        version: 0,
        facetValues: [{ facetCode: "color", code: "green" }],
        patch: {},
      },
      cookie,
    )
    expect(replaced.status).toBe(200)
    expect((await detailOf(h, cookie, publicId)).facetValues).toEqual([
      { facetCode: "color", code: "green" },
    ])

    const cleared = await h.call(
      "products/update",
      { publicId, version: 1, facetValues: [], patch: {} },
      cookie,
    )
    expect(cleared.status).toBe(200)
    expect((await detailOf(h, cookie, publicId)).facetValues).toEqual([])

    await h.call(
      "products/update",
      { publicId, version: 2, facetValues: [{ facetCode: "color", code: "red" }], patch: {} },
      cookie,
    )
    await h.call("products/update", { publicId, version: 3, patch: { robots: "noindex" } }, cookie)
    expect((await detailOf(h, cookie, publicId)).facetValues).toEqual([
      { facetCode: "color", code: "red" },
    ])
  })

  it("unknown facet values are rejected, and an assigned value cannot be deleted", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")

    const unknown = await h.call(
      "products/create",
      product("tee", "T-1", [{ facetCode: "color", code: "missing" }]),
      cookie,
    )
    expect(unknown.status).toBe(400)

    const created = await h.call(
      "products/create",
      product("tee", "T-1", [{ facetCode: "color", code: "red" }]),
      cookie,
    )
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
    h.setup()
    await addFacet(facetClient, "size")
    await addValue(facetClient, "size", "s")
    await addValue(facetClient, "size", "m")
    const created = (
      (await (await h.call("products/create", product("tee", "T-1"), cookie)).json()) as {
        json: { publicId: string }
      }
    ).json

    const added = (
      (await (
        await h.call(
          "products/variants/create",
          {
            productPublicId: created.publicId,
            variant: {
              sku: "T-2",
              taxCategoryCode: "standard",
              facetValues: [{ facetCode: "size", code: "m" }],
            },
          },
          cookie,
        )
      ).json()) as { json: { publicId: string } }
    ).json
    const variantId = created.publicId
    const detail = (
      (await (await h.call("products/get", { publicId: variantId }, cookie)).json()) as {
        json: {
          variants: { publicId: string; facetValues: { facetCode: string; code: string }[] }[]
        }
      }
    ).json
    expect(detail.variants.find((row) => row.publicId === added.publicId)?.facetValues).toEqual([
      { facetCode: "size", code: "m" },
    ])

    await h.call(
      "products/variants/update",
      {
        publicId: added.publicId,
        productPublicId: created.publicId,
        version: 0,
        patch: { facetValues: [{ facetCode: "size", code: "s" }] },
      },
      cookie,
    )
    const after = (
      (await (await h.call("products/get", { publicId: created.publicId }, cookie)).json()) as {
        json: {
          variants: { publicId: string; facetValues: { facetCode: string; code: string }[] }[]
        }
      }
    ).json
    expect(after.variants.find((row) => row.publicId === added.publicId)?.facetValues).toEqual([
      { facetCode: "size", code: "s" },
    ])
  })

  it("upsertMany applies facet values through the same schema and core path", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")
    await addValue(facetClient, "color", "green")
    const call = async (facetValues: unknown) => {
      const res = await h.call(
        "products/upsertMany",
        { items: [product("tee", "U-1", facetValues)] },
        cookie,
      )
      expect(res.status).toBe(200)
      return ((await res.json()) as { json: { value?: { status: string; publicId: string } }[] })
        .json[0]?.value
    }

    expect(await call([{ facetCode: "color", code: "red" }])).toMatchObject({ status: "created" })
    expect(await call([{ facetCode: "color", code: "red" }])).toMatchObject({ status: "unchanged" })
    const updated = await call([{ facetCode: "color", code: "green" }])
    expect(updated).toMatchObject({ status: "updated" })
    const detail = await detailOf(h, cookie, updated?.publicId ?? "")
    expect(detail.facetValues).toEqual([{ facetCode: "color", code: "green" }])
  })

  it("shop facet counts and filtering see the value after the reindex job", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const facetClient = facetsClient(h, cookie)
    h.setup()
    await addFacet(facetClient, "color")
    await addValue(facetClient, "color", "red")
    const created = await h.call(
      "products/create",
      { ...product("tee", "S-1", [{ facetCode: "color", code: "red" }]), status: "active" },
      cookie,
    )
    const publicId = ((await created.json()) as { json: { publicId: string } }).json.publicId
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

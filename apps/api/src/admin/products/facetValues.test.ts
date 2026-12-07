import { reindexProduct } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { HOST, harness, setupAndLogin } from "./__testing__/harness"

const EN = [{ lang: "en", name: "Color" }]

async function addFacet(h: Awaited<ReturnType<typeof harness>>, cookie: string, code: string) {
  const created = await h.call("facets/create", { code, translations: EN }, cookie)
  expect(created.status).toBe(200)
}

async function addValue(
  h: Awaited<ReturnType<typeof harness>>,
  cookie: string,
  facetCode: string,
  code: string,
) {
  const created = await h.call(
    "facets/values/create",
    { facetCode, code, translations: EN },
    cookie,
  )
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
    h.setup()
    await addFacet(h, cookie, "color")
    await addValue(h, cookie, "color", "red")
    await addValue(h, cookie, "color", "green")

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
    h.setup()
    await addFacet(h, cookie, "color")
    await addValue(h, cookie, "color", "red")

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
    const deleted = await h.call(
      "facets/values/delete",
      { facetCode: "color", code: "red" },
      cookie,
    )
    expect(deleted.status).toBe(409)
  })

  it("writes variant facet values on variant create and update", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()
    await addFacet(h, cookie, "size")
    await addValue(h, cookie, "size", "s")
    await addValue(h, cookie, "size", "m")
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
    h.setup()
    await addFacet(h, cookie, "color")
    await addValue(h, cookie, "color", "red")
    await addValue(h, cookie, "color", "green")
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
    h.setup()
    await addFacet(h, cookie, "color")
    await addValue(h, cookie, "color", "red")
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

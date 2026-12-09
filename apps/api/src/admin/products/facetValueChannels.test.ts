import { hc } from "hono/client"
import { describe, expect, it } from "vitest"
import type { RpcApp } from "../../rpc"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { twoChannels } from "../__testing__/twoChannels"
import { cookieOf, HOST, OWNER, pair } from "./__testing__/harness"

const EN = [{ lang: "en", name: "Color" }]

const product = (slug: string, sku: string, facetCode: string, code: string) => ({
  translations: [{ lang: "en", name: slug, slug }],
  variants: [{ sku, taxCategoryCode: "standard" }],
  facetValues: [{ facetCode, code }],
})

describe("product facet value channel rule", () => {
  it("a sub-channel admin cannot attach another channel's value, only its own", async () => {
    const { h, b, asB } = await twoChannels()
    const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
    const ownerFacets = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.facets
    const wholesaleFacets = hc<RpcApp>(`http://${HOST}/rpc`, {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
      headers: { cookie: b, "x-openmers-channel": "wholesale" },
    }).admin.facets

    expect(
      (await ownerFacets.create.$post({ json: { code: "color", translations: EN } })).status,
    ).toBe(200)
    expect(
      (
        await ownerFacets.values.create.$post({
          json: { facetCode: "color", code: "red", translations: EN },
        })
      ).status,
    ).toBe(200)

    const foreign = await asB("products/create", product("foreign", "W-1", "color", "red"))
    expect(foreign.status).toBe(400)
    expect(foreign.body).toMatchObject({ code: "INVALID_INPUT" })

    expect(
      (await wholesaleFacets.create.$post({ json: { code: "finish", translations: EN } })).status,
    ).toBe(200)
    expect(
      (
        await wholesaleFacets.values.create.$post({
          json: { facetCode: "finish", code: "matte", translations: EN },
        })
      ).status,
    ).toBe(200)

    const own = await asB("products/create", product("own", "W-2", "finish", "matte"))
    expect(own.status).toBe(200)
    const publicId = (own.body as { publicId: string }).publicId
    const detail = await asB("products/get", { publicId })
    expect(detail.body).toMatchObject({ facetValues: [{ facetCode: "finish", code: "matte" }] })
  })
})

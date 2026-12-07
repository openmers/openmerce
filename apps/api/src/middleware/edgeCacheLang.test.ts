import { describe, expect, it } from "vitest"
import { channel, HOST, harness } from "./edgeCacheHarness"

describe("edgeCache language segments", () => {
  it("keeps the product page of two languages in separate cache entries", async () => {
    const h = harness([
      channel({ publicId: "chn_1", code: "main", defaultLang: "tr", langs: ["tr", "en"] }),
    ])
    const url = `http://${HOST}/api/catalog/product?slug=x`

    const tr = await h.app.request(url, { headers: { "x-openmers-lang": "tr" } })
    expect(tr.headers.get("x-om-edge")).toBe("miss")
    await h.flush()
    const en = await h.app.request(url, { headers: { "x-openmers-lang": "en" } })
    expect(en.headers.get("x-om-edge")).toBe("miss")
    await h.flush()
    expect(h.entries.size).toBe(2)

    expect(await (await h.app.request(url, { headers: { "x-openmers-lang": "tr" } })).text()).toBe(
      JSON.stringify({ lang: "tr" }),
    )
    expect(await (await h.app.request(url, { headers: { "x-openmers-lang": "en" } })).text()).toBe(
      JSON.stringify({ lang: "en" }),
    )
  })
})

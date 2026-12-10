import type { ExternalTaxInput } from "@openmers/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { externalTaxEndpoint, httpExternalTaxPort } from "./httpExternalTax"

afterEach(() => vi.unstubAllGlobals())

const input: ExternalTaxInput = {
  address: { country: "TR", region: "34" },
  lines: [{ id: "line-1", amount: 1000, category: "standard" }],
  currency: "TRY",
}

describe("externalTaxEndpoint", () => {
  it("accepts HTTPS and localhost HTTP", () => {
    expect(externalTaxEndpoint("https://tax.example.com/quote")?.host).toBe("tax.example.com")
    expect(externalTaxEndpoint("http://localhost:8080/quote")?.host).toBe("localhost:8080")
    expect(externalTaxEndpoint("http://127.0.0.1/quote")?.host).toBe("127.0.0.1")
  })

  it("rejects plain HTTP on a remote host and invalid URLs", () => {
    expect(externalTaxEndpoint("http://tax.example.com/quote")).toBeUndefined()
    expect(externalTaxEndpoint("not a url")).toBeUndefined()
  })
})

describe("httpExternalTaxPort", () => {
  it("stays off without a URL", () => {
    expect(httpExternalTaxPort({})).toBeUndefined()
    expect(httpExternalTaxPort({ OPENMERS_EXTERNAL_TAX_URL: "http://remote.test" })).toBeUndefined()
  })

  it("posts the input with a bearer token and reads the quote", async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return new Response(
        JSON.stringify({ ok: true, taxes: [{ id: "line-1", tax: 180, rateBp: 1800 }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    })

    const port = httpExternalTaxPort({
      OPENMERS_EXTERNAL_TAX_URL: "https://tax.example.com/quote",
      OPENMERS_EXTERNAL_TAX_TOKEN: "tok-1",
    })
    await expect(port?.quote(input)).resolves.toEqual({
      ok: true,
      taxes: [{ id: "line-1", tax: 180, rateBp: 1800 }],
    })
    expect(String(calls[0]?.url)).toBe("https://tax.example.com/quote")
    expect(calls[0]?.init).toMatchObject({
      method: "POST",
      redirect: "manual",
      body: JSON.stringify(input),
    })
    expect(new Headers(calls[0]?.init?.headers).get("authorization")).toBe("Bearer tok-1")
  })

  it("reads a malformed payload or non-2xx response as a refusal", async () => {
    vi.stubGlobal("fetch", async () => new Response("not json", { status: 200 }))
    const bad = httpExternalTaxPort({ OPENMERS_EXTERNAL_TAX_URL: "https://tax.test/q" })
    await expect(bad?.quote(input)).resolves.toMatchObject({ ok: false })

    vi.stubGlobal("fetch", async () => new Response("down", { status: 503 }))
    await expect(bad?.quote(input)).resolves.toMatchObject({ ok: false })
  })

  it("rejects on a timeout so the fallback wrapper can take over", async () => {
    vi.stubGlobal(
      "fetch",
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
        }),
    )
    const port = httpExternalTaxPort(
      { OPENMERS_EXTERNAL_TAX_URL: "https://tax.test/q" },
      { timeoutMs: 5 },
    )
    await expect(port?.quote(input)).rejects.toThrow("aborted")
  })

  it("rejects when the transport fails", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("network down")
    })
    const port = httpExternalTaxPort({ OPENMERS_EXTERNAL_TAX_URL: "https://tax.test/q" })
    await expect(port?.quote(input)).rejects.toThrow("network down")
  })
})

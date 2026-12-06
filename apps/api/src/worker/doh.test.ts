import { assertPublicHttps } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { createDohResolver, type DohFetch } from "./doh"

const HOST = "hooks.example.com"
const ENDPOINT = "https://doh.test/resolve"

type DnsRecord = { type: number; data: string }
type DnsBody = { Status?: number; Answer?: DnsRecord[] } | string

/** Fake DoH endpoint: the `type` query parameter picks the A or AAAA body. */
function fakeDoh(bodies: { A?: DnsBody; AAAA?: DnsBody }): {
  fetch: DohFetch
  calls: Array<{ url: string; accept: string | null }>
} {
  const calls: Array<{ url: string; accept: string | null }> = []
  const fetch: DohFetch = async (input, init) => {
    const url = new URL(input)
    calls.push({ url: input, accept: new Headers(init?.headers).get("accept") })
    const body = url.searchParams.get("type") === "AAAA" ? bodies.AAAA : bodies.A
    if (typeof body === "string") return new Response(body, { status: 200 })
    return Response.json(body ?? { Status: 0 })
  }
  return { fetch, calls }
}

function answer(...records: DnsRecord[]): DnsBody {
  return { Status: 0, Answer: records }
}

describe("createDohResolver", () => {
  it("resolves a public A record and asks for A and AAAA with the JSON accept header", async () => {
    const fake = fakeDoh({
      // A CNAME comes first; it is ignored (not followed) and only the A record is kept.
      A: answer({ type: 5, data: "alias.example.net." }, { type: 1, data: "93.184.216.34" }),
      AAAA: { Status: 0 },
    })
    const resolve = createDohResolver({ fetch: fake.fetch, endpoint: ENDPOINT })

    await expect(resolve(HOST)).resolves.toEqual(["93.184.216.34"])

    expect(fake.calls).toHaveLength(2)
    expect(fake.calls.map((call) => call.accept)).toEqual([
      "application/dns-json",
      "application/dns-json",
    ])
    expect(fake.calls.map((call) => new URL(call.url).searchParams.get("type")).sort()).toEqual([
      "A",
      "AAAA",
    ])
    for (const call of fake.calls) {
      expect(call.url.startsWith(`${ENDPOINT}?name=${HOST}&type=`)).toBe(true)
    }
  })

  it("works for a host with only an AAAA record", async () => {
    const fake = fakeDoh({
      A: { Status: 0 },
      AAAA: answer({ type: 28, data: "2606:4700:4700::1111" }),
    })
    const resolve = createDohResolver({ fetch: fake.fetch, endpoint: ENDPOINT })

    await expect(resolve(HOST)).resolves.toEqual(["2606:4700:4700::1111"])
    await expect(assertPublicHttps(`https://${HOST}/hooks`, { resolve })).resolves.toMatchObject({
      addresses: ["2606:4700:4700::1111"],
    })
  })

  it.each([
    ["10.0.0.1", 1],
    ["::1", 28],
  ] as const)("makes the real guard reject a host that resolves to %s", async (address, type) => {
    const fake = fakeDoh({
      A: type === 1 ? answer({ type: 1, data: address }) : { Status: 0 },
      AAAA: type === 28 ? answer({ type: 28, data: address }) : { Status: 0 },
    })
    await expect(
      assertPublicHttps(`https://${HOST}/hooks`, {
        resolve: createDohResolver({ fetch: fake.fetch, endpoint: ENDPOINT }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_WEBHOOK_URL" })
  })

  it("rejects when both families return an empty answer", async () => {
    const fake = fakeDoh({ A: { Status: 0 }, AAAA: { Status: 0 } })
    await expect(
      createDohResolver({ fetch: fake.fetch, endpoint: ENDPOINT })(HOST),
    ).rejects.toThrow(/no address/)
  })

  it.each([500, 429])("rejects a non-200 response (%i)", async (status) => {
    const fetch: DohFetch = async () => new Response("nope", { status })
    await expect(createDohResolver({ fetch, endpoint: ENDPOINT })(HOST)).rejects.toThrow(
      new RegExp(`HTTP ${status}`),
    )
  })

  it("rejects a malformed JSON body", async () => {
    const fetch: DohFetch = async () =>
      new Response("{not json", { status: 200, headers: { "content-type": "application/json" } })
    await expect(createDohResolver({ fetch, endpoint: ENDPOINT })(HOST)).rejects.toThrow(/JSON/)
  })

  it("rejects when the query hangs past the timeout", async () => {
    const fetch: DohFetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal
        const abort = () => reject(new Error("aborted by timeout"))
        if (signal?.aborted) abort()
        else signal?.addEventListener("abort", abort)
      })
    await expect(
      createDohResolver({ fetch, endpoint: ENDPOINT, timeoutMs: 20 })(HOST),
    ).rejects.toThrow(/aborted by timeout/)
  })
})

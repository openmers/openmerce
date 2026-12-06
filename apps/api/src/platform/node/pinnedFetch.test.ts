import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { describe, expect, it } from "vitest"
import { createPinnedLookup, createPinnedWebhookFetch, type PinnedLookupEntry } from "./pinnedFetch"

const PUBLIC = "93.184.216.34"
const PUBLIC_V6 = "2606:2800:220:1:248:1893:25c8:1946"
const PRIVATE = "127.0.0.1"

type Answer = {
  error: NodeJS.ErrnoException | null
  single?: string
  family?: number
  addresses?: PinnedLookupEntry[]
}

/** Minimal stand-in for `net.connect`: calls the lookup and records what it answered. */
function ask(
  lookup: ReturnType<typeof createPinnedLookup>,
  options: { all?: boolean; family?: number } = {},
): Answer {
  let answer: Answer = { error: new Error("lookup did not call back") as NodeJS.ErrnoException }
  lookup("webhooks.example.com", options, (error, address, family) => {
    answer = Array.isArray(address)
      ? { error, addresses: address }
      : { error, single: address, family }
  })
  return answer
}

describe("createPinnedLookup", () => {
  it("answers with the pinned address", () => {
    const lookup = createPinnedLookup([PUBLIC])

    expect(ask(lookup)).toEqual({ error: null, single: PUBLIC, family: 4 })
    expect(ask(lookup, { all: true })).toEqual({
      error: null,
      addresses: [{ address: PUBLIC, family: 4 }],
    })
  })

  it("honours the requested address family", () => {
    const lookup = createPinnedLookup([PUBLIC, PUBLIC_V6])

    expect(ask(lookup, { family: 6 })).toEqual({ error: null, single: PUBLIC_V6, family: 6 })
    expect(ask(lookup, { family: 4 })).toEqual({ error: null, single: PUBLIC, family: 4 })
    expect(ask(lookup, { family: 6, all: true })).toEqual({
      error: null,
      addresses: [{ address: PUBLIC_V6, family: 6 }],
    })
  })

  it("fails closed when the validated list has no address of the requested family", () => {
    const lookup = createPinnedLookup([PUBLIC])

    expect(ask(lookup, { family: 6 }).error?.code).toBe("ENOTFOUND")
  })

  it("a resolver answering public then private cannot move the connection", async () => {
    // Hostile record: public for the guard's answer, private from the second answer on.
    let calls = 0
    const hostileResolve = async () => {
      calls += 1
      return calls === 1 ? [PUBLIC] : [PRIVATE]
    }
    const checked = await hostileResolve()
    const lookup = createPinnedLookup(checked)

    // Every connection attempt reuses the checked answer; none asks the resolver again.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(ask(lookup)).toEqual({ error: null, single: PUBLIC, family: 4 })
    }
    expect(calls).toBe(1)
    await expect(hostileResolve()).resolves.toEqual([PRIVATE])
  })

  it("rejects a list without IP addresses", () => {
    expect(() => createPinnedLookup([])).toThrow(/at least one IP address/)
    expect(() => createPinnedLookup(["webhooks.example.com"])).toThrow(/at least one IP address/)
  })
})

describe("createPinnedWebhookFetch", () => {
  it("connects to the pinned address and keeps the original Host header", async () => {
    const seen: { host?: string; method?: string } = {}
    const server = createServer((request, response) => {
      seen.host = request.headers.host
      seen.method = request.method
      response.writeHead(204).end()
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const { port } = server.address() as AddressInfo
    try {
      // `.invalid` never resolves: only the pinned address can make this request arrive.
      const response = await createPinnedWebhookFetch()(
        `http://pinned.invalid:${port}/hooks`,
        { method: "POST", body: "{}" },
        { addresses: ["127.0.0.1"] },
      )
      expect(response.status).toBe(204)
      expect(seen).toEqual({ host: `pinned.invalid:${port}`, method: "POST" })
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it("falls back to the global fetch without validated addresses", async () => {
    const fetchImpl = createPinnedWebhookFetch()
    // Dev mode has no resolver, so the call must not be pinned and must fail on the missing name.
    await expect(
      fetchImpl("http://pinned.invalid/hooks", { method: "POST" }, { addresses: [] }),
    ).rejects.toThrow()
  })
})

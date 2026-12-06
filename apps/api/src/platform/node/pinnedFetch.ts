import { isIP, type LookupFunction } from "node:net"
import type { WebhookFetch } from "@openmers/core"
import { Agent, type RequestInit as UndiciRequestInit, fetch as undiciFetch } from "undici"

/**
 * Node-only pinned webhook transport (roadmap 64.1). `assertPublicHttps` checks the addresses a
 * webhook host resolves to; this module makes the socket go to one of exactly those addresses, so a
 * hostile DNS server cannot answer with a public address for the check and a private one for the
 * connection (DNS rebinding).
 */

export type PinnedLookupEntry = { address: string; family: number }

/** The subset of `net`'s lookup options this lookup reads; Node allows the family as a name. */
export type PinnedLookupOptions = {
  all?: boolean
  family?: number | "IPv4" | "IPv6"
}

export type PinnedLookupCallback = (
  error: NodeJS.ErrnoException | null,
  address?: string | PinnedLookupEntry[],
  family?: number,
) => void

/** Shape of the `lookup` hook `net.connect`/`tls.connect` accepts. */
export type PinnedLookup = (
  hostname: string,
  options: PinnedLookupOptions,
  callback: PinnedLookupCallback,
) => void

function notFound(message: string): NodeJS.ErrnoException {
  const error = new Error(message) as NodeJS.ErrnoException
  error.code = "ENOTFOUND"
  return error
}

/**
 * A `net` lookup that never resolves a name: it answers from the list the SSRF guard validated.
 * Only the first matching address is returned. A requested `family` (4 or 6) is honoured; when the
 * validated list has no address of that family the lookup fails closed instead of falling back to
 * DNS. `all: true` (the shape `net.connect` may request) still returns a one-element list.
 */
export function createPinnedLookup(addresses: readonly string[]): PinnedLookup {
  const pinned: PinnedLookupEntry[] = addresses.map((address) => ({
    address,
    family: isIP(address),
  }))
  const first = pinned[0]
  if (first === undefined || pinned.some((entry) => entry.family === 0)) {
    throw new Error("pinned lookup needs at least one IP address")
  }

  return (_hostname, options, callback) => {
    const wanted =
      options.family === 4 || options.family === "IPv4"
        ? 4
        : options.family === 6 || options.family === "IPv6"
          ? 6
          : 0
    const entry = wanted === 0 ? first : pinned.find((item) => item.family === wanted)
    if (entry === undefined) {
      callback(notFound(`no pinned IPv${wanted} address for this host`))
      return
    }
    if (options.all) callback(null, [entry])
    else callback(null, entry.address, entry.family)
  }
}

/**
 * Webhook fetch that pins the connection. Without validated addresses (dev mode with no resolver
 * configured) it falls back to the global fetch. The TLS SNI and the `Host` header stay the
 * original hostname: only the TCP connect step reads the pinned lookup.
 */
export function createPinnedWebhookFetch(): WebhookFetch {
  return async (url, init, resolution) => {
    const addresses = resolution?.addresses ?? []
    if (addresses.length === 0) return globalThis.fetch(url, init)

    const agent = new Agent({
      // `net`'s type demands an address on the error branch too; the runtime (and this lookup)
      // omits it there, so the cast only bridges that mismatch.
      connect: { lookup: createPinnedLookup(addresses) as unknown as LookupFunction },
    })
    try {
      // DOM and undici `RequestInit` differ only in type identity (`Headers`, `BodyInit`).
      const request = {
        ...init,
        body: init.body as UndiciRequestInit["body"],
        dispatcher: agent,
      } as unknown as UndiciRequestInit
      const response = await undiciFetch(url, request)
      // Delivery only reads the status; dropping the body releases the socket before the agent closes.
      await response.body?.cancel().catch(() => undefined)
      return response as unknown as Response
    } finally {
      await agent.close().catch(() => undefined)
    }
  }
}

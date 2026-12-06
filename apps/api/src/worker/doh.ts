import type { HostResolver } from "@openmers/core"

/**
 * DNS over HTTPS (JSON) resolver for the Worker target: Workers has no DNS lookup API, and the
 * webhook SSRF guard must see the addresses a hostname resolves to before delivery (roadmap 64.1).
 * Fail-closed: transport errors, non-200 responses, malformed bodies and empty answers throw; this
 * resolver never falls back to "allow".
 */

const DEFAULT_ENDPOINT = "https://cloudflare-dns.com/dns-query"
const DEFAULT_TIMEOUT_MS = 3_000
const TYPE_A = 1
const TYPE_AAAA = 28

/** Request function: the global `fetch` in the Worker, a fake in tests. */
export type DohFetch = (input: string, init?: RequestInit) => Promise<Response>

export type DohResolverOptions = {
  fetch?: DohFetch
  /** DoH JSON endpoint; defaults to Cloudflare's public resolver. */
  endpoint?: string
  /** Tests only: timeout for both lookups; defaults to 3 s. */
  timeoutMs?: number
}

type DnsJsonAnswer = { type?: unknown; data?: unknown }
type DnsJsonBody = { Status?: unknown; Answer?: unknown }

function queryType(type: number): string {
  return type === TYPE_A ? "A" : "AAAA"
}

function readBody(value: unknown): DnsJsonBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("DoH response is not a JSON object")
  }
  return value as DnsJsonBody
}

/** Keeps only A/AAAA records; CNAME records are ignored and never followed, other types are dropped. */
function addressesFrom(body: DnsJsonBody, type: number): string[] {
  const answers = body.Answer
  if (answers === undefined) return []
  if (!Array.isArray(answers)) throw new Error("DoH response has a non-array Answer")
  const found: string[] = []
  for (const entry of answers) {
    if (typeof entry !== "object" || entry === null) throw new Error("DoH answer is not an object")
    const { type: entryType, data } = entry as DnsJsonAnswer
    if (entryType !== type) continue
    if (typeof data !== "string" || data === "") throw new Error("DoH answer has no address")
    found.push(data)
  }
  return found
}

async function query(
  request: DohFetch,
  endpoint: string,
  hostname: string,
  type: number,
  signal: AbortSignal,
): Promise<string[]> {
  const url = `${endpoint}?name=${encodeURIComponent(hostname)}&type=${queryType(type)}`
  const response = await request(url, { headers: { accept: "application/dns-json" }, signal })
  if (!response.ok) throw new Error(`DoH query failed: HTTP ${response.status}`)
  let json: unknown
  try {
    json = await response.json()
  } catch {
    throw new Error("DoH response is not valid JSON")
  }
  const body = readBody(json)
  if (body.Status !== undefined && body.Status !== 0) {
    throw new Error(`DoH query failed: status ${String(body.Status)}`)
  }
  return addressesFrom(body, type)
}

/**
 * Builds a core `HostResolver` that asks the DoH JSON endpoint for A and AAAA in parallel. A family
 * with no records is normal (AAAA-only hosts); only a combined empty answer is an error.
 */
export function createDohResolver(options: DohResolverOptions = {}): HostResolver {
  const request = options.fetch ?? ((input, init) => fetch(input, init))
  const endpoint = options.endpoint ?? DEFAULT_ENDPOINT
  return async (hostname) => {
    const signal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    const [ipv4, ipv6] = await Promise.all([
      query(request, endpoint, hostname, TYPE_A, signal),
      query(request, endpoint, hostname, TYPE_AAAA, signal),
    ])
    if (ipv4.length === 0 && ipv6.length === 0) {
      throw new Error(`DoH returned no address for ${hostname}`)
    }
    return [...ipv4, ...ipv6]
  }
}

// Residual risk (roadmap 64.1, open): the checked address is not pinned for the subsequent fetch, so a
// TTL-0 record can swap the IP between resolution and connection (DNS rebinding).

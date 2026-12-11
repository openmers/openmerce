import { AppError } from "../types"
import { isBlockedAddress, isIpLiteral } from "./address"

/** Injectable DNS resolver: tests and the Node worker pass their own; core never imports a DNS module. */
export type HostResolver = (hostname: string) => Promise<readonly string[]>

export type AssertPublicHttpsOptions = {
  /** Local dev/tests only (`OPENMERS_WEBHOOK_ALLOW_PRIVATE=1`): skips the private-address filter. */
  allowPrivate?: boolean
  /** When present, every resolved address is checked too (delivery time). Omitted = syntax check only. */
  resolve?: HostResolver
}

/** A checked webhook URL plus the addresses that passed the check (empty when no resolver ran). */
export type PublicHttpsTarget = {
  url: URL
  /**
   * Exactly the addresses `resolve` returned and this guard accepted. Delivery hands them to a
   * pinned fetch so the connection goes to one of them instead of resolving the name again.
   */
  addresses: readonly string[]
}

function reject(message: string): never {
  throw new AppError("INVALID_WEBHOOK_URL", message)
}

/**
 * Validates a webhook URL (04-genisletme/03 §7): `https`, no credentials, no localhost, no IP literal and no
 * private/loopback/link-local address. Installation does the syntax check; delivery passes `resolve` too.
 */
export async function assertPublicHttps(
  raw: string,
  options: AssertPublicHttpsOptions = {},
): Promise<PublicHttpsTarget> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return reject("webhook URL is not valid")
  }
  if (url.protocol !== "https:") return reject("webhook URL must use https")
  if (url.username !== "" || url.password !== "") {
    return reject("webhook URL must not contain credentials")
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "")
  if (hostname === "") return reject("webhook URL has no hostname")
  const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname

  if (!options.allowPrivate) {
    if (bare === "localhost" || bare.endsWith(".localhost")) {
      return reject("webhook URL cannot be localhost")
    }
    if (isIpLiteral(bare)) return reject("webhook URL cannot use an IP literal")
  }

  if (options.resolve) {
    const addresses = await options.resolve(bare)
    if (addresses.length === 0) return reject("webhook host could not be resolved")
    if (!options.allowPrivate && addresses.some(isBlockedAddress)) {
      return reject("webhook URL resolves to a private network")
    }
    return { url, addresses }
  }
  return { url, addresses: [] }
}

// The Node delivery path pins the connection to `addresses` through a custom `lookup`
// (`apps/api/src/platform/node/pinnedFetch.ts`), so the address cannot change between this check and
// the socket. The Worker target has no such hook and keeps the DNS-over-HTTPS check only (roadmap 64.1).

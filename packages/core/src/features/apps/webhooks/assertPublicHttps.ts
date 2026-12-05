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
): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return reject("webhook adresi geçerli bir URL değil")
  }
  if (url.protocol !== "https:") return reject("webhook adresi https olmalı")
  if (url.username !== "" || url.password !== "") {
    return reject("webhook adresinde kimlik bilgisi olamaz")
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "")
  if (hostname === "") return reject("webhook adresinde sunucu adı yok")
  const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname

  if (!options.allowPrivate) {
    if (bare === "localhost" || bare.endsWith(".localhost")) {
      return reject("webhook adresi localhost olamaz")
    }
    if (isIpLiteral(bare)) return reject("webhook adresinde IP sabiti kullanılamaz")
  }

  if (options.resolve) {
    const addresses = await options.resolve(bare)
    if (addresses.length === 0) return reject("webhook sunucusu çözümlenemedi")
    if (!options.allowPrivate && addresses.some(isBlockedAddress)) {
      return reject("webhook adresi özel ağa çözümleniyor")
    }
  }
  return url
}

// shortcut: DNS rebinding (roadmap 47, open risk 197) — the address is checked before `fetch`, but fetch resolves
// again, so a TTL-0 record can swap the IP between the two. Workers/Node fetch cannot pin the IP; revisit when the
// platform exposes a dispatcher or an IP-pinned request option.

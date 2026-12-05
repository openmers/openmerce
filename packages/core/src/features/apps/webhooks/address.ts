// IP literal parsing for the webhook SSRF guard (04-genisletme/03 §7). Pure: no DNS, no fetch.

/** Dotted quad → four octets, or `null` when the string is not an IPv4 literal. */
export function parseIpv4(value: string): number[] | null {
  const parts = value.split(".")
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const n = Number(part)
    if (n > 255) return null
    octets.push(n)
  }
  return octets
}

/** Blocked IPv4 ranges: unspecified, private, loopback, link-local (metadata), CGNAT, multicast/reserved. */
export function isBlockedIpv4(octets: readonly number[]): boolean {
  const [a = 0, b = 0] = octets
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10/8
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // 100.64/10 CGNAT
    (a === 169 && b === 254) || // 169.254/16 (metadata)
    (a === 172 && b >= 16 && b <= 31) || // 172.16/12
    (a === 192 && b === 168) || // 192.168/16
    a >= 224 // multicast + reserved
  )
}

function groupsToBytes(groups: readonly string[]): Uint8Array | null {
  if (groups.length !== 8) return null
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 8; i += 1) {
    const group = groups[i] ?? ""
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null
    const n = Number.parseInt(group, 16)
    bytes[i * 2] = n >> 8
    bytes[i * 2 + 1] = n & 0xff
  }
  return bytes
}

function expandGroups(input: string): string[] | null {
  if (input === "") return []
  let groups = input.split(":")
  if (groups.length === 0) return null
  const last = groups.at(-1)
  if (last?.includes(".")) {
    const v4 = parseIpv4(last)
    if (!v4) return null
    groups = [
      ...groups.slice(0, -1),
      (((v4[0] ?? 0) << 8) | (v4[1] ?? 0)).toString(16),
      (((v4[2] ?? 0) << 8) | (v4[3] ?? 0)).toString(16),
    ]
  }
  return groups
}

/** IPv6 literal (with `::`, optional zone and embedded IPv4) → 16 bytes, or `null`. */
export function parseIpv6(value: string): Uint8Array | null {
  let s = value.trim().toLowerCase().split("%")[0] ?? ""
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1)
  const halves = s.split("::")
  if (halves.length > 2) return null
  const head = expandGroups(halves[0] ?? "")
  const tail = halves.length === 2 ? expandGroups(halves[1] ?? "") : []
  if (!head || !tail) return null
  if (halves.length === 2) {
    const fill = 8 - head.length - tail.length
    if (fill < 0) return null
    return groupsToBytes([...head, ...Array<string>(fill).fill("0"), ...tail])
  }
  return groupsToBytes(head)
}

function embeddedIpv4(bytes: Uint8Array, offset: number): number[] {
  return [
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  ]
}

function isMappedOrCompatibleIpv6(bytes: Uint8Array): boolean {
  for (let i = 0; i < 10; i += 1) if (bytes[i] !== 0) return false
  // ::ffff:a.b.c.d and the deprecated ::a.b.c.d carry an IPv4 address in the last 4 bytes.
  return true
}

/** Blocked IPv6: unspecified, loopback, ULA, link-local, multicast and IPv4-mapped private addresses. */
export function isBlockedIpv6(bytes: Uint8Array): boolean {
  if (bytes.every((b) => b === 0)) return true
  if (bytes.slice(0, 15).every((b) => b === 0) && bytes[15] === 1) return true
  if (((bytes[0] ?? 0) & 0xfe) === 0xfc) return true // fc00::/7
  if (bytes[0] === 0xfe && ((bytes[1] ?? 0) & 0xc0) === 0x80) return true // fe80::/10
  if (bytes[0] === 0xff) return true // ff00::/8 multicast
  if (isMappedOrCompatibleIpv6(bytes)) {
    const [a = 0, b = 0, c = 0, d = 0] = embeddedIpv4(bytes, 12)
    // Public IPv4 is only allowed through the mapped/legacy form if the embedded address is public.
    return isBlockedIpv4([a, b, c, d])
  }
  return false
}

/** Fail-closed: an unparseable address is treated as blocked. */
export function isBlockedAddress(address: string): boolean {
  const v4 = parseIpv4(address)
  if (v4) return isBlockedIpv4(v4)
  const v6 = parseIpv6(address)
  if (v6) return isBlockedIpv6(v6)
  return true
}

/** Whether the hostname is an IP literal (no DNS lookup has happened yet). */
export function isIpLiteral(hostname: string): boolean {
  const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname
  return parseIpv4(bare) !== null || parseIpv6(bare) !== null
}

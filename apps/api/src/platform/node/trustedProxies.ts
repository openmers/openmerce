import { BlockList, isIP } from "node:net"

/**
 * `OPENMERS_TRUSTED_PROXIES` (comma-separated addresses or CIDR ranges) → "may this address set
 * forwarding headers?". A malformed entry throws at startup rather than silently trusting less.
 */
export function trustedProxies(list: string): (address: string) => boolean {
  const trusted = new BlockList()
  const family = (ip: string) => (isIP(ip) === 6 ? "ipv6" : "ipv4")
  for (const entry of list
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)) {
    const [ip = "", prefix] = entry.split("/")
    if (!isIP(ip)) throw new Error(`OPENMERS_TRUSTED_PROXIES: not an IP address: ${entry}`)
    if (prefix === undefined) trusted.addAddress(ip, family(ip))
    else trusted.addSubnet(ip, Number(prefix), family(ip))
  }
  return (address) => isIP(address) !== 0 && trusted.check(address, family(address))
}

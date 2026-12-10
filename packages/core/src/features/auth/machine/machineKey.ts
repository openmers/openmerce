export const MACHINE_KEY_PREFIXES = ["omk_live", "omk_test"] as const
export type MachineKeyPrefix = (typeof MACHINE_KEY_PREFIXES)[number]

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")

/** Whether `presented` has the shape of a machine key (known prefix); says nothing about validity. */
export function isMachineKey(presented: string): boolean {
  return MACHINE_KEY_PREFIXES.some((prefix) => presented.startsWith(`${prefix}_`))
}

/** SHA-256 hex digest of a key, the form stored in `api_keys.key_hash`. */
export async function sha256Hex(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))))
}

/** New key `<prefix>_<64 hex>`; only its SHA-256 digest is stored, the key is shown once. */
export async function issueKey(
  prefix: MachineKeyPrefix,
  randomBytes: (length: number) => Uint8Array,
): Promise<{ key: string; digest: string }> {
  const key = `${prefix}_${hex(randomBytes(32))}`
  return { key, digest: await sha256Hex(key) }
}

/** Constant-time digest comparison of a presented key against the stored digest. */
export async function verifyKey(presented: string, storedDigest: string): Promise<boolean> {
  if (!isMachineKey(presented)) return false
  const digest = await sha256Hex(presented)
  if (digest.length !== storedDigest.length) return false
  let diff = 0
  for (let i = 0; i < digest.length; i++) diff |= digest.charCodeAt(i) ^ storedDigest.charCodeAt(i)
  return diff === 0
}

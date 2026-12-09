/** One-time setup key from injected random bytes (hex, 64 chars), so tests stay deterministic. */
export function generateSetupKey(randomBytes: (length: number) => Uint8Array): string {
  return [...randomBytes(32)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** Constant-time comparison; differing lengths are unequal without leaking where they differ. */
export function setupKeyMatches(expected: string, given: string): boolean {
  if (expected.length === 0 || expected.length !== given.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i)
  return diff === 0
}

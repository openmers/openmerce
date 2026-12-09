export type Deprecation = { path: string; sunset: string; note: string }

/** Endpoints and fields scheduled for removal; empty until the first API is deprecated. */
export const DEPRECATIONS: readonly Deprecation[] = []

/** `Deprecation` and `Sunset` response headers for a deprecated path, or null when it is not listed. */
export function deprecationHeaders(
  path: string,
  list: readonly Deprecation[] = DEPRECATIONS,
): Record<string, string> | null {
  const entry = list.find((item) => item.path === path)
  if (!entry) return null
  return { Deprecation: "true", Sunset: new Date(entry.sunset).toUTCString() }
}

export type PersonalizationLine = { key: string; text: string }

/**
 * Stored personalization values → printable `key: value` rows. Booleans read as "yes", other
 * values as their string form. `null`/missing values give an empty list.
 */
export function personalizationLines(
  values: Record<string, unknown> | null | undefined,
): PersonalizationLine[] {
  return Object.entries(values ?? {}).map(([key, value]) => ({
    key,
    text: value === true ? "yes" : String(value),
  }))
}

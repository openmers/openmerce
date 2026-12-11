export type PersonalizationLine = { key: string; text: string }

// An image field stores the media id of the upload; the shopper never needs to read it.
const MEDIA_ID = /^med_[0-9A-Z]{10,}$/

/**
 * Stored personalization values → printable `key: value` rows. Booleans read as "yes", other
 * values as their string form. `null`/missing values give an empty list.
 */
export function personalizationLines(
  values: Record<string, unknown> | null | undefined,
): PersonalizationLine[] {
  return Object.entries(values ?? {}).map(([key, value]) => ({
    key,
    text: value === true ? "yes" : MEDIA_ID.test(String(value)) ? "image attached" : String(value),
  }))
}

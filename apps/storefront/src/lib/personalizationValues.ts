export type PersonalizationLine = {
  key: string
  text: string
  /** Short-lived signed URL of the uploaded image; `null` for text values or a missing link. */
  imageUrl: string | null
}

// An image field stores the media id of the upload; the shopper never needs to read it.
const MEDIA_ID = /^med_[0-9A-Z]{10,}$/

/**
 * Stored personalization values → printable `key: value` rows. Booleans read as "yes", other
 * values as their string form. An image value (a media id) carries the signed link from `images`
 * so the templates can show a thumbnail. `null`/missing values give an empty list.
 */
export function personalizationLines(
  values: Record<string, unknown> | null | undefined,
  images: Record<string, string> = {},
): PersonalizationLine[] {
  return Object.entries(values ?? {}).map(([key, value]) => {
    const mediaId = typeof value === "string" && MEDIA_ID.test(value)
    return {
      key,
      text: value === true ? "yes" : mediaId ? "image attached" : String(value),
      imageUrl: mediaId ? (images[key] ?? null) : null,
    }
  })
}

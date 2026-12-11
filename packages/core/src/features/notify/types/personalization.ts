// Printable personalization rows for order e-mails (15-bildirimler §2). The stored value is the
// validated `PersonalizationValue` snapshot: text is the customer's input, `true` is a checked
// boolean, and an image field holds the private upload's `med_` id, which a customer cannot use.

/** One `key: value` row; the template escapes both parts when it renders HTML. */
export type PersonalizationRow = { label: string; value: string }

/** Only a media public id is hidden; ordinary text that happens to start with `med_` stays visible. */
const MEDIA_ID = /^med_[0-9A-Z]{10,}$/

/** Stored personalization JSON → printable rows; booleans read as "yes", image uploads as "image attached". */
export function personalizationRows(
  values: Record<string, unknown> | null | undefined,
): PersonalizationRow[] {
  return Object.entries(values ?? {}).map(([label, value]) => ({
    label,
    value: value === true ? "yes" : MEDIA_ID.test(String(value)) ? "image attached" : String(value),
  }))
}

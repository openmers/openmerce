const DEFAULT_LOCALE = "en-US"

const DEFAULT_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }

/** Formats an epoch-millisecond timestamp, defaulting to a medium date and a short time. */
export function formatDate(
  ms: number,
  locale = DEFAULT_LOCALE,
  options: Intl.DateTimeFormatOptions = DEFAULT_OPTIONS,
): string {
  return new Intl.DateTimeFormat(locale, options).format(new Date(ms))
}

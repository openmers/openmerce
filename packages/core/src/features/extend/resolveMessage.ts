export type Messages = Readonly<Record<string, Readonly<Record<string, string>>>>

/** Picks the message by Accept-Language, then the channel default, then `en`; a missing key throws. */
export function resolveMessage(
  messages: Messages,
  key: string,
  acceptLanguage: string | null,
  channelDefault: string,
): string {
  const requested = (acceptLanguage ?? "")
    .split(",")
    .map((part) => part.split(";")[0]?.trim().toLowerCase() ?? "")
    .filter(Boolean)
  const order = [
    ...requested.flatMap((tag) => [tag, tag.split("-")[0] ?? ""]),
    channelDefault,
    "en",
  ]
  for (const locale of order) {
    const text = messages[locale]?.[key]
    if (text !== undefined) return text
  }
  throw new Error(`Missing message "${key}".`)
}

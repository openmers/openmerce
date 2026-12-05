import { createDefaultChannel, insertChannel, type Platform } from "@openmers/core"

export type SeedChannelInput = {
  publicId?: string
  code?: string
  currency?: string
  lang?: string
  timezone?: string
  domain?: string
  /** `false` writes a second channel without the built-in theme; the default path seeds it. */
  isDefault?: boolean
}

/**
 * Test seed for `channels`. The default channel goes through `createDefaultChannel`
 * (primary domain + built-in theme); a second channel goes through `insertChannel`.
 */
export async function createChannel(
  p: Pick<Platform, "db" | "atomic">,
  input: SeedChannelInput = {},
  now = Date.now(),
): Promise<string> {
  if (input.isDefault !== false) {
    return createDefaultChannel(
      p,
      {
        publicId: input.publicId,
        code: input.code ?? "default",
        currency: input.currency,
        lang: input.lang,
        timezone: input.timezone,
        domain: input.domain,
      },
      now,
    )
  }
  const currency = input.currency ?? "USD"
  const lang = input.lang ?? "en"
  return insertChannel(
    p,
    {
      publicId: input.publicId,
      code: input.code ?? "second",
      defaultCurrency: currency,
      currencies: [currency],
      defaultLang: lang,
      langs: [lang],
      timezone: input.timezone ?? "UTC",
      isDefault: false,
    },
    now,
  )
}

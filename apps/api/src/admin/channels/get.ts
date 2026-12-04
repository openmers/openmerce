import { base } from "../../orpc/base"
import { channelOr404 } from "./lookup"

/** `admin.channels.get`: settings and domains from the in-memory snapshot (refreshed after writes). */
export const getChannelRoute = base.admin.channels.get.handler(({ input, context }) => {
  const c = channelOr404(context, input.id)
  return {
    id: c.publicId,
    code: c.code,
    defaultCurrency: c.defaultCurrency,
    defaultLang: c.defaultLang,
    isDefault: c.isDefault,
    currencies: c.currencies,
    langs: c.langs,
    timezone: c.timezone,
    version: c.settingsVersion,
    domains: c.domains.map((d) => ({
      domain: d.domain,
      isPrimary: d.isPrimary,
      secondaryMode: d.secondaryMode,
      defaultLang: d.defaultLang,
    })),
  }
})

import { base } from "../../orpc/base"

/** `admin.channels.list`: served from the in-memory channel snapshot (`loadChannels`), no extra query. */
const listChannelsRoute = base.admin.channels.list.handler(({ context }) =>
  context.snapshot.channels.map((channel) => ({
    id: channel.publicId,
    code: channel.code,
    defaultCurrency: channel.defaultCurrency,
    defaultLang: channel.defaultLang,
    isDefault: channel.isDefault,
  })),
)

export const channelsRouter = { list: listChannelsRoute }

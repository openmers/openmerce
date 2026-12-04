import { base } from "../../orpc/base"
import { domainsRouter } from "./domains"
import { getChannelRoute } from "./get"
import { updateChannelRoute } from "./update"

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

export const channelsRouter = {
  list: listChannelsRoute,
  get: getChannelRoute,
  update: updateChannelRoute,
  domains: domainsRouter,
}

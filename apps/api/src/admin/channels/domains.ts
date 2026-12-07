import {
  insertChannelDomain,
  normalizeHost,
  removeChannelDomain,
  setPrimaryChannelDomain,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { rethrowChannel, targetChannelOr404 } from "./lookup"

const locked = (message: string) => new ORPCError("DOMAIN_LOCKED", { message })

/** `admin.channels.domains.add`: the first domain of a channel becomes its primary. */
const addDomainRoute = base.admin.channels.domains.add.handler(
  async ({ input, context, procedure }) => {
    const channel = targetChannelOr404(context, procedure, input.id)
    const domain = normalizeHost(input.domain)
    if (!domain) throw new ORPCError("INVALID_INPUT", { message: "alan adı boş" })
    try {
      await insertChannelDomain(
        context.platform,
        { channelId: channel.id, domain, isPrimary: channel.domains.length === 0 },
        context.now,
      )
    } catch (error) {
      rethrowChannel(error)
    }
    context.invalidateChannels()
    return { ok: true as const }
  },
)

/** `admin.channels.domains.remove`: never strands the store or the admin making the call. */
const removeDomainRoute = base.admin.channels.domains.remove.handler(
  async ({ input, context, procedure }) => {
    const channel = targetChannelOr404(context, procedure, input.id)
    const domain = normalizeHost(input.domain)
    const row = channel.domains.find((d) => d.domain === domain)
    if (!row) throw new ORPCError("NOT_FOUND", { message: "alan adı bulunamadı" })
    if (context.host && normalizeHost(context.host) === domain) {
      throw locked("bu istek bu alan adından geliyor")
    }
    if (row.isPrimary && (channel.isDefault || channel.domains.length > 1)) {
      throw locked("önce başka bir alan adını birincil yapın")
    }
    // The SQL guard covers a stale snapshot for the default channel's last domain.
    if ((await removeChannelDomain(context.platform, channel.id, domain)) === 0) {
      throw locked("varsayılan kanalın son alan adı silinemez")
    }
    context.invalidateChannels()
    return { ok: true as const }
  },
)

/** `admin.channels.domains.setPrimary`: 404 if the domain is not on this channel. */
const setPrimaryDomainRoute = base.admin.channels.domains.setPrimary.handler(
  async ({ input, context, procedure }) => {
    const channel = targetChannelOr404(context, procedure, input.id)
    const n = await setPrimaryChannelDomain(context.platform, channel.id, input.domain, context.now)
    if (n === 0) throw new ORPCError("NOT_FOUND", { message: "alan adı bulunamadı" })
    context.invalidateChannels()
    return { ok: true as const }
  },
)

export const domainsRouter = {
  add: addDomainRoute,
  remove: removeDomainRoute,
  setPrimary: setPrimaryDomainRoute,
}

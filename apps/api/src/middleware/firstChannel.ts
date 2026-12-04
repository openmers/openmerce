import {
  type ChannelRegistry,
  type ChannelSnapshot,
  createDefaultChannel,
  loadChannels,
  normalizeHost,
  type Platform,
} from "@openmers/core"

/**
 * Fresh install: with no channel at all every request would 404 before the setup wizard can run.
 * The first admin call creates the default channel bound to its Host (setup step 2), so the setup
 * gate can answer. Whoever reaches setup first owns the store anyway; the domain can be changed later.
 * shortcut: store name, currency and language are not asked yet (USD, en); move into the setup wizard step 2 form.
 */
export function firstChannel(
  platform: Platform,
  channels: Pick<ChannelRegistry, "get"> & Partial<Pick<ChannelRegistry, "invalidate">>,
): (host: string, now: number) => Promise<ChannelSnapshot> {
  let pending: Promise<void> | undefined
  return async (host, now) => {
    // Concurrent first calls share one insert; a lost race (unique index) is fine if a channel now exists.
    pending ??= createDefaultChannel(platform, { domain: normalizeHost(host) }, now)
      .then(
        () => undefined,
        async (error) => {
          if ((await loadChannels(platform)).length === 0) throw error
        },
      )
      .finally(() => {
        pending = undefined
      })
    await pending
    channels.invalidate?.()
    return channels.get(now)
  }
}

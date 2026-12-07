import { useEffect, useRef } from "react"
import { $channel } from "../../lib/channel"
import type { ChannelOption } from "./ChannelsField"

/**
 * On create the API links the request channel; tick it once options arrive unless the user already
 * touched the field. `isTouched` then decides whether `setChannels` should run at submit.
 */
export function useDefaultChannel({
  channels,
  value,
  onChange,
}: {
  channels: ChannelOption[] | undefined
  value: string[]
  onChange: (channelIds: string[]) => void
}) {
  const touched = useRef(false)
  const activeCode = $channel.get()

  useEffect(() => {
    if (!channels || touched.current) return
    // No stored choice: the API resolves the channel from Host, shown here as the default one.
    const active = channels.find((channel) =>
      activeCode ? channel.code === activeCode : channel.isDefault,
    )
    if (!active) return
    if (value.length === 0) onChange([active.id])
  }, [channels, activeCode, value.length, onChange])

  return {
    markTouched: () => {
      touched.current = true
    },
    isTouched: () => touched.current,
  }
}

import { useStore } from "@nanostores/react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@openmers/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { $channel } from "../../lib/channel"
import { usePermissions } from "../../lib/permissions"

/** Picks the channel sent as `x-openmers-channel`; every cached query is refetched for the new channel. */
export function ChannelSelector() {
  const channel = useStore($channel)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const query = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })
  const channels = query.data ?? []

  function change(code: string) {
    $channel.set(code)
    void queryClient.invalidateQueries()
  }

  return (
    <Select
      value={channel || undefined}
      onValueChange={change}
      size="small"
      disabled={channels.length === 0}
    >
      <SelectTrigger aria-label="Channel" className="w-48">
        <SelectValue placeholder="Default channel" />
      </SelectTrigger>
      <SelectContent>
        {channels.map((item) => (
          <SelectItem key={item.id} value={item.code}>
            {item.code} ({item.defaultCurrency})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

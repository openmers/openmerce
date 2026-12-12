import { useStore } from "@nanostores/react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Text } from "@openmers/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { $channel } from "../../lib/channel"
import { usePermissions } from "../../lib/permissions"

/** Picks the channel sent as `x-openmers-channel`; every cached query is refetched for the new channel. */
export function ChannelSelector() {
  const channel = useStore($channel)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const query = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })
  const channels = query.data ?? []

  function change(code: string) {
    $channel.set(code)
    void queryClient.invalidateQueries()
  }

  const error = query.error ? toApiError(query.error).message : null

  return (
    <div className="flex items-center gap-2">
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
      {error && (
        <Text size="small" role="alert" title={error} className="text-fg-error whitespace-nowrap">
          Channels unavailable
        </Text>
      )}
    </div>
  )
}

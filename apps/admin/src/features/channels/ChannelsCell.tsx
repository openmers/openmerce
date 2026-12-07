import { Skeleton, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { usePermissions } from "../../lib/permissions"

/** Renders the channel codes an entity runs on; "Nowhere" when the set is empty. */
export function ChannelsCell({
  channelIds,
  isPending,
  isError,
}: {
  channelIds: string[] | undefined
  isPending: boolean
  isError: boolean
}) {
  const { can } = usePermissions()
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })

  if (isPending) return <Skeleton className="h-4 w-16" />
  if (isError || !channelIds) return <Text size="small">—</Text>
  if (channelIds.length === 0) return <Text size="small">Nowhere</Text>
  const label = (id: string) => channels.data?.find((channel) => channel.id === id)?.code ?? id
  return <Text size="small">{channelIds.map(label).join(", ")}</Text>
}

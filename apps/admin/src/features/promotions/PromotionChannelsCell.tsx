import { Skeleton, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { usePermissions } from "../../lib/permissions"

/** Lists every channel a promotion runs on; the list endpoint is scoped to one channel. */
export function PromotionChannelsCell({ publicId }: { publicId: string }) {
  // shortcut: one get per row (page is 20), move channelIds into the list response if it grows
  const { can } = usePermissions()
  const detail = useQuery(orpc.admin.promotions.get.queryOptions({ input: { publicId } }))
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: can("channels:read"),
  })

  if (detail.isPending) return <Skeleton className="h-4 w-16" />
  if (detail.error) return <Text size="small">—</Text>
  const ids = detail.data.channelIds
  if (ids.length === 0) return <Text size="small">Nowhere</Text>
  const label = (id: string) => channels.data?.find((channel) => channel.id === id)?.code ?? id
  return <Text size="small">{ids.map(label).join(", ")}</Text>
}

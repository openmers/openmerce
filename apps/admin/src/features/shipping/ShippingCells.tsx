import { Skeleton, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc, rpc } from "../../lib/api"
import { usePermissions } from "../../lib/permissions"
import { ChannelsCell } from "../channels/ChannelsCell"

/** Zone name for a method; "Everywhere" when the method has no zone. */
export function ShippingZoneCell({ zoneId }: { zoneId: string | null }) {
  const { can } = usePermissions()
  const tax = useQuery({
    ...orpc.admin.tax.categories.list.queryOptions({ input: {} }),
    enabled: can("products:read"),
  })
  if (zoneId === null) return <Text size="small">Everywhere</Text>
  const name = tax.data?.zones.find((zone) => zone.id === zoneId)?.name ?? zoneId
  return <Text size="small">{name}</Text>
}

/** Channel codes for a method; the list endpoint omits `channelIds`, so read the detail per row. */
export function ShippingMethodChannelsCell({ publicId }: { publicId: string }) {
  // shortcut: one get per row (page is 20), move channelIds into the list response if it grows
  const detail = useQuery(rpc.admin.shippingMethods.get.queryOptions({ input: { publicId } }))
  if (detail.isPending) return <Skeleton className="h-4 w-16" />
  return (
    <ChannelsCell channelIds={detail.data?.channelIds} isPending={false} isError={detail.isError} />
  )
}

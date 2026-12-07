import { Skeleton } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { ChannelsCell } from "../channels/ChannelsCell"

/** Channel codes for a method; the list endpoint omits `channelIds`, so read the detail per row. */
export function PaymentMethodChannelsCell({ code }: { code: string }) {
  // shortcut: one get per row (page is 20), move channelIds into the list response if it grows
  const detail = useQuery(orpc.admin.paymentMethods.get.queryOptions({ input: { code } }))
  if (detail.isPending) return <Skeleton className="h-4 w-16" />
  return (
    <ChannelsCell channelIds={detail.data?.channelIds} isPending={false} isError={detail.isError} />
  )
}

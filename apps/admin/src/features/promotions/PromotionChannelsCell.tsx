import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { ChannelsCell } from "../channels/ChannelsCell"

/** Lists every channel a promotion runs on; the list endpoint is scoped to one channel. */
export function PromotionChannelsCell({ publicId }: { publicId: string }) {
  // shortcut: one get per row (page is 20), move channelIds into the list response if it grows
  const detail = useQuery(orpc.admin.promotions.get.queryOptions({ input: { publicId } }))
  return (
    <ChannelsCell
      channelIds={detail.data?.channelIds}
      isPending={detail.isPending}
      isError={detail.isError}
    />
  )
}

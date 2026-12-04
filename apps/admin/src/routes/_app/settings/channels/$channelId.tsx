import { createFileRoute } from "@tanstack/react-router"
import { ChannelEdit } from "../../../../features/channels/ChannelEdit"

export const Route = createFileRoute("/_app/settings/channels/$channelId")({
  component: function ChannelRoute() {
    const { channelId } = Route.useParams()
    return <ChannelEdit id={channelId} />
  },
})

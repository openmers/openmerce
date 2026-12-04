import { createFileRoute } from "@tanstack/react-router"
import { HostShell } from "../../../features/builder/HostShell"

export const Route = createFileRoute("/_host/s/$sessionId")({
  component: function SessionRoute() {
    return <HostShell sessionId={Route.useParams().sessionId} />
  },
})

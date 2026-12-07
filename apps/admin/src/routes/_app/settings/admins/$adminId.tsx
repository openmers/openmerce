import { createFileRoute } from "@tanstack/react-router"
import { AdminDetail } from "../../../../features/admins/AdminDetail"

export const Route = createFileRoute("/_app/settings/admins/$adminId")({
  component: function AdminRoute() {
    const { adminId } = Route.useParams()
    return <AdminDetail adminId={adminId} />
  },
})

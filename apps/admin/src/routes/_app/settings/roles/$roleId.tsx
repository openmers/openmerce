import { createFileRoute } from "@tanstack/react-router"
import { RoleEdit } from "../../../../features/roles/RoleEdit"

export const Route = createFileRoute("/_app/settings/roles/$roleId")({
  component: function RoleRoute() {
    const { roleId } = Route.useParams()
    return <RoleEdit roleId={roleId} />
  },
})

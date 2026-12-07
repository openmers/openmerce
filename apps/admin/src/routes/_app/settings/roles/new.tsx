import { createFileRoute } from "@tanstack/react-router"
import { RoleCreate } from "../../../../features/roles/RoleCreate"

export const Route = createFileRoute("/_app/settings/roles/new")({
  component: RoleCreate,
})

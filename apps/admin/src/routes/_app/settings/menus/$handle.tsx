import { createFileRoute } from "@tanstack/react-router"
import { MenuEdit } from "../../../../features/menus/MenuEdit"

export const Route = createFileRoute("/_app/settings/menus/$handle")({
  component: function MenuRoute() {
    const { handle } = Route.useParams()
    return <MenuEdit handle={handle} />
  },
})

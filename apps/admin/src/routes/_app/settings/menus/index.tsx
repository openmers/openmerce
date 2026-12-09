import { createFileRoute } from "@tanstack/react-router"
import { MenusPage } from "../../../../features/menus/MenusPage"

export const Route = createFileRoute("/_app/settings/menus/")({ component: MenusPage })

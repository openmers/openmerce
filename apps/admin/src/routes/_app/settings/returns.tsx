import { createFileRoute } from "@tanstack/react-router"
import { ReturnSettingsPage } from "../../../features/returns/ReturnSettingsPage"

export const Route = createFileRoute("/_app/settings/returns")({ component: ReturnSettingsPage })

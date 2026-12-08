import { createFileRoute } from "@tanstack/react-router"
import { NotificationsSettingsPage } from "../../../features/notifications/NotificationsSettingsPage"

export const Route = createFileRoute("/_app/settings/notifications")({
  component: NotificationsSettingsPage,
})

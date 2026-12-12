import { createFileRoute } from "@tanstack/react-router"
import { CartReminderSettingsPage } from "../../../features/carts/CartReminderSettingsPage"

export const Route = createFileRoute("/_app/settings/cart-reminder")({
  component: CartReminderSettingsPage,
})

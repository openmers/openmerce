import { createFileRoute } from "@tanstack/react-router"
import { WishlistSettingsPage } from "../../../features/wishlist/WishlistSettingsPage"

export const Route = createFileRoute("/_app/settings/wishlist")({
  component: WishlistSettingsPage,
})

import { createFileRoute } from "@tanstack/react-router"
import { BackInStockSettingsPage } from "../../../features/backInStock/BackInStockSettingsPage"

export const Route = createFileRoute("/_app/settings/back-in-stock")({
  component: BackInStockSettingsPage,
})

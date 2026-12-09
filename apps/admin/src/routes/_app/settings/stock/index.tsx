import { createFileRoute } from "@tanstack/react-router"
import { StockLocationsPage } from "../../../../features/stock/StockLocationsPage"

export const Route = createFileRoute("/_app/settings/stock/")({
  component: StockLocationsPage,
})

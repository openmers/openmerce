import { createFileRoute } from "@tanstack/react-router"
import { PriceListsPage } from "../../../../features/prices/PriceListsPage"

export const Route = createFileRoute("/_app/settings/prices/")({ component: PriceListsPage })

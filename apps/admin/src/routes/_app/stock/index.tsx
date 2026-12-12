import { createFileRoute } from "@tanstack/react-router"
import { StockLevelsPage } from "../../../features/stock/StockLevelsPage"

export const Route = createFileRoute("/_app/stock/")({ component: StockLevelsPage })

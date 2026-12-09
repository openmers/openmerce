import { createFileRoute } from "@tanstack/react-router"
import { PriceListDetailPage } from "../../../../features/prices/PriceListDetailPage"

export const Route = createFileRoute("/_app/settings/prices/$priceListId")({
  component: function PriceListRoute() {
    const { priceListId } = Route.useParams()
    return <PriceListDetailPage priceListId={priceListId} />
  },
})

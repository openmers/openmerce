import { createFileRoute } from "@tanstack/react-router"
import { VariantStockPage } from "../../../../features/stock/VariantStockPage"

export const Route = createFileRoute("/_app/settings/stock/$variantPublicId")({
  component: function VariantStockRoute() {
    const { variantPublicId } = Route.useParams()
    return <VariantStockPage variantPublicId={variantPublicId} />
  },
})

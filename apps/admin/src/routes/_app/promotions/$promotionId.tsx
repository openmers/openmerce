import { createFileRoute } from "@tanstack/react-router"
import { PromotionEdit } from "../../../features/promotions/PromotionEdit"

export const Route = createFileRoute("/_app/promotions/$promotionId")({
  component: function PromotionRoute() {
    const { promotionId } = Route.useParams()
    return <PromotionEdit id={promotionId} />
  },
})

import { createFileRoute } from "@tanstack/react-router"
import { PromotionCreate } from "../../../features/promotions/PromotionCreate"

export const Route = createFileRoute("/_app/promotions/new")({ component: PromotionCreate })

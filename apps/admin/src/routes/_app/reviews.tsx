import { createFileRoute } from "@tanstack/react-router"
import { ReviewsPage } from "../../features/reviews/ReviewsPage"

export const Route = createFileRoute("/_app/reviews")({ component: ReviewsPage })

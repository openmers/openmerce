import { createFileRoute } from "@tanstack/react-router"
import { AbandonedCartsPage } from "../../../features/carts/AbandonedCartsPage"

export const Route = createFileRoute("/_app/carts/abandoned")({ component: AbandonedCartsPage })

import { createFileRoute } from "@tanstack/react-router"
import { ShippingMethodCreate } from "../../../../features/shipping/ShippingMethodCreate"

export const Route = createFileRoute("/_app/settings/shipping/new")({
  component: ShippingMethodCreate,
})

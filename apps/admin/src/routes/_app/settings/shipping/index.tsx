import { createFileRoute } from "@tanstack/react-router"
import { ShippingMethodsPage } from "../../../../features/shipping/ShippingMethodsPage"

export const Route = createFileRoute("/_app/settings/shipping/")({
  component: ShippingMethodsPage,
})

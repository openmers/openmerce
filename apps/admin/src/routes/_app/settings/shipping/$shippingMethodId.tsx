import { createFileRoute } from "@tanstack/react-router"
import { ShippingMethodEdit } from "../../../../features/shipping/ShippingMethodEdit"

export const Route = createFileRoute("/_app/settings/shipping/$shippingMethodId")({
  component: function ShippingMethodRoute() {
    const { shippingMethodId } = Route.useParams()
    return <ShippingMethodEdit id={shippingMethodId} />
  },
})

import { createFileRoute } from "@tanstack/react-router"
import { CustomerDetail } from "../../../features/customers/CustomerDetail"

export const Route = createFileRoute("/_app/customers/$customerId")({
  component: function CustomerRoute() {
    const { customerId } = Route.useParams()
    return <CustomerDetail id={customerId} />
  },
})

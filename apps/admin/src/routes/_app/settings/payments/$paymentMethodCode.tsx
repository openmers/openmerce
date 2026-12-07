import { createFileRoute } from "@tanstack/react-router"
import { PaymentMethodEdit } from "../../../../features/payments/PaymentMethodEdit"

export const Route = createFileRoute("/_app/settings/payments/$paymentMethodCode")({
  component: function PaymentMethodRoute() {
    const { paymentMethodCode } = Route.useParams()
    return <PaymentMethodEdit code={paymentMethodCode} />
  },
})
